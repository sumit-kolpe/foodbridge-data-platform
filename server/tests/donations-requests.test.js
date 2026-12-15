// HTTP tests for donations (Q2 feed, POST /donations) and requests
// (POST /requests, Q4 request tracking), including every business-rule check.
const fakeDb = require('./helpers/fake-db');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const srv = require('./helpers/server');
const Q = require('../src/queries');

before(srv.start);
after(srv.stop);
beforeEach(fakeDb.reset);

// The API clock starts at 2026-11-10 12:00, so these are future / past times.
const FUTURE = '2026-12-20 12:00';
const LATER = '2026-12-31 12:00';
const PAST = '2026-01-01 08:00';

const donor = { organization_id: 400, organization_type: 'donor', status: 'active' };
const recipient = { organization_id: 10, organization_type: 'recipient', status: 'active' };

describe('GET /donations/available (Q2)', () => {
  test('passes the clock, category and limit; reports the count', async () => {
    fakeDb.on(Q.Q2_AVAILABLE_DONATIONS, [{ donation_id: 1 }, { donation_id: 2 }]);
    const r = await srv.get('/donations/available?category_id=3&limit=2');
    assert.equal(r.status, 200);
    const [now, cat, limit] = fakeDb.paramsOf(Q.Q2_AVAILABLE_DONATIONS);
    assert.match(now, /^2026-11-10 12:0/);
    assert.deepEqual([cat, limit], [3, 2]);
    assert.equal(r.body.meta.count, 2);
  });

  test('defaults to all categories and 50 rows; rejects limit > 200', async () => {
    fakeDb.on(Q.Q2_AVAILABLE_DONATIONS, []);
    await srv.get('/donations/available');
    assert.deepEqual(fakeDb.paramsOf(Q.Q2_AVAILABLE_DONATIONS).slice(1), [null, 50]);
    assert.equal((await srv.get('/donations/available?limit=500')).status, 400);
  });
});

describe('POST /donations', () => {
  const body = {
    donor_org_id: 400, category_id: 3, quantity: 40, expires_at: LATER, pickup_deadline: FUTURE,
  };

  test('creates a donation (201) for an active donor', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, [donor]);
    fakeDb.on(Q.CATEGORY_EXISTS, [{ '?column?': 1 }]);
    fakeDb.on(Q.INSERT_DONATION, (p) => [{ donation_id: 150001, donor_org_id: p[0], quantity: p[2] }]);
    const r = await srv.post('/donations', body);
    assert.equal(r.status, 201);
    assert.deepEqual(r.body.data, { donation_id: 150001, donor_org_id: 400, quantity: 40 });
    const p = fakeDb.paramsOf(Q.INSERT_DONATION);
    assert.deepEqual([p[4], p[5]], ['2026-12-31 12:00:00', '2026-12-20 12:00:00']);
  });

  const invalid = [
    ['missing body fields', {}, /'donor_org_id' is required/],
    ['zero quantity', { ...body, quantity: 0 }, /'quantity' must be >= 1/],
    ['bad timestamp', { ...body, expires_at: 'soon' }, /timestamp like/],
    ['expiry in the past', { ...body, expires_at: PAST, pickup_deadline: PAST }, /'expires_at' must be in the future/],
    ['pickup deadline in the past', { ...body, pickup_deadline: PAST }, /must not be in the past/],
    ['pickup after expiry', { ...body, expires_at: FUTURE, pickup_deadline: LATER }, /must not be after 'expires_at'/],
  ];
  for (const [name, b, msg] of invalid) {
    test(`400: ${name}`, async () => {
      const r = await srv.post('/donations', b);
      assert.equal(r.status, 400);
      assert.match(r.body.error.message, msg);
    });
  }

  test('404 for an unknown donor, 409 for a recipient-only or inactive organization', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, []);
    assert.equal((await srv.post('/donations', body)).status, 404);
    fakeDb.on(Q.ORGANIZATION_BY_ID, [recipient]);
    const notDonor = await srv.post('/donations', body);
    assert.equal(notDonor.status, 409);
    assert.match(notDonor.body.error.message, /not registered as a donor/);
    fakeDb.on(Q.ORGANIZATION_BY_ID, [{ ...donor, status: 'inactive' }]);
    assert.match((await srv.post('/donations', body)).body.error.message, /inactive/);
  });

  test('404 for an unknown category', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, [donor]);
    fakeDb.on(Q.CATEGORY_EXISTS, []);
    const r = await srv.post('/donations', body);
    assert.equal(r.status, 404);
    assert.match(r.body.error.message, /Category 3 not found/);
  });
});

describe('POST /requests', () => {
  const body = { recipient_org_id: 10, category_id: 3, requested_quantity: 90, needed_by: FUTURE };

  test('creates a request (201) for an active recipient', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, [{ ...recipient, organization_type: 'both' }]);
    fakeDb.on(Q.CATEGORY_EXISTS, [{}]);
    fakeDb.on(Q.INSERT_REQUEST, [{ request_id: 120001 }]);
    const r = await srv.post('/requests', body);
    assert.equal(r.status, 201);
    assert.equal(r.body.data.request_id, 120001);
  });

  test('400 for a past needed_by and for a missing quantity', async () => {
    assert.match((await srv.post('/requests', { ...body, needed_by: PAST })).body.error.message, /must not be in the past/);
    const { requested_quantity, ...noQty } = body;
    assert.equal((await srv.post('/requests', noQty)).status, 400);
  });

  test('404 / 409 for unknown, donor-only or inactive organizations and unknown categories', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, []);
    assert.equal((await srv.post('/requests', body)).status, 404);
    fakeDb.on(Q.ORGANIZATION_BY_ID, [donor]);
    assert.match((await srv.post('/requests', body)).body.error.message, /not registered as a recipient/);
    fakeDb.on(Q.ORGANIZATION_BY_ID, [{ ...recipient, status: 'inactive' }]);
    assert.equal((await srv.post('/requests', body)).status, 409);
    fakeDb.on(Q.ORGANIZATION_BY_ID, [recipient]);
    fakeDb.on(Q.CATEGORY_EXISTS, []);
    assert.equal((await srv.post('/requests', body)).status, 404);
  });
});

describe('GET /requests/:id/allocations (Q4)', () => {
  test('returns matches with allocated and delivered totals (cancelled excluded)', async () => {
    fakeDb.on(Q.REQUEST_BY_ID, [{ request_id: 7, requested_quantity: 100 }]);
    fakeDb.on(Q.Q4_REQUEST_ALLOCATIONS, [
      { allocation_id: 1, status: 'delivered', quantity_allocated: 30 },
      { allocation_id: 2, status: 'confirmed', quantity_allocated: 20 },
      { allocation_id: 3, status: 'cancelled', quantity_allocated: 50 },
    ]);
    const r = await srv.get('/requests/7/allocations');
    assert.equal(r.status, 200);
    assert.equal(r.body.data.length, 3);
    assert.equal(r.body.meta.servings_allocated, 50);
    assert.equal(r.body.meta.servings_delivered, 30);
    assert.equal(r.body.meta.request.request_id, 7);
  });

  test('404 for an unknown request, 400 for id 0', async () => {
    fakeDb.on(Q.REQUEST_BY_ID, []);
    assert.equal((await srv.get('/requests/123456789/allocations')).status, 404);
    assert.equal((await srv.get('/requests/0/allocations')).status, 400);
  });
});
