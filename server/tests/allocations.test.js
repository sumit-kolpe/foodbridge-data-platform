// HTTP tests for /allocations: matching a donation to a request (POST) and
// moving a match through its status workflow (PATCH). Both run in a
// transaction; these tests check every rule that can reject a match, that a
// rejected match rolls back, and that a successful one commits.
const fakeDb = require('./helpers/fake-db');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const srv = require('./helpers/server');
const Q = require('../src/queries');

before(srv.start);
after(srv.stop);
beforeEach(fakeDb.reset);

const donation = {
  donation_id: 11, category_id: 3, status: 'available', remaining: 40, pickup_deadline: '2026-12-01T12:00:00',
};
const request = {
  request_id: 22, category_id: 3, status: 'open', outstanding: 60, needed_by: '2026-12-05T12:00:00',
};
const body = { donation_id: 11, request_id: 22, quantity: 25 };

/** Register the locked rows and the write statements for a successful match. */
function setup({ d = donation, r = request } = {}) {
  fakeDb.on(Q.LOCK_DONATION, d ? [d] : []);
  fakeDb.on(Q.LOCK_REQUEST, r ? [r] : []);
  fakeDb.on(Q.INSERT_ALLOCATION, (p) => [{ allocation_id: 900, donation_id: p[0], request_id: p[1], quantity_allocated: p[2], status: 'pending' }]);
  fakeDb.on(Q.REFRESH_DONATION_STATUS, [{ status: 'partially_allocated' }]);
  fakeDb.on(Q.REFRESH_REQUEST_STATUS, [{ status: 'partially_fulfilled' }]);
}

const lastTx = () => fakeDb.calls.filter((c) => ['BEGIN', 'COMMIT', 'ROLLBACK'].includes(c.sql)).map((c) => c.sql);

describe('POST /allocations', () => {
  test('creates a match (201), refreshes both statuses and commits', async () => {
    setup();
    const res = await srv.post('/allocations', body);
    assert.equal(res.status, 201);
    assert.equal(res.body.data.allocation_id, 900);
    assert.deepEqual(res.body.meta, { donation_status: 'partially_allocated', request_status: 'partially_fulfilled' });
    assert.deepEqual(lastTx(), ['BEGIN', 'COMMIT']);
  });

  test('400 for missing or invalid fields (no transaction started)', async () => {
    assert.equal((await srv.post('/allocations', {})).status, 400);
    assert.equal((await srv.post('/allocations', { ...body, quantity: -1 })).status, 400);
    assert.equal((await srv.post('/allocations')).status, 400);
    assert.deepEqual(lastTx(), []);
  });

  const conflicts = [
    ['unknown donation', { d: null }, 404, /Donation 11 not found/],
    ['unknown request', { r: null }, 404, /Request 22 not found/],
    ['donation already fully allocated', { d: { ...donation, status: 'fully_allocated' } }, 409, /is fully_allocated/],
    ['pickup window closed', { d: { ...donation, pickup_deadline: '2026-01-01T00:00:00' } }, 409, /pickup window has closed/],
    ['request already fulfilled', { r: { ...request, status: 'fulfilled' } }, 409, /is fulfilled/],
    ['request past needed_by', { r: { ...request, needed_by: '2026-01-01T00:00:00' } }, 409, /past its needed-by/],
    ['different food categories', { r: { ...request, category_id: 9 } }, 409, /different food categories/],
    ['more than the donation has left', { d: { ...donation, remaining: 10 } }, 409, /exceeds what is available/],
    ['more than the request still needs', { r: { ...request, outstanding: 5 } }, 409, /exceeds what is available/],
  ];
  for (const [name, rows, status, msg] of conflicts) {
    test(`${status}: ${name} - rolled back`, async () => {
      setup(rows);
      const res = await srv.post('/allocations', body);
      assert.equal(res.status, status);
      assert.match(res.body.error.message, msg);
      assert.deepEqual(lastTx(), ['BEGIN', 'ROLLBACK']);
      assert.equal(fakeDb.paramsOf(Q.INSERT_ALLOCATION), undefined, 'nothing inserted');
    });
  }

  test('409 includes details for category and quantity conflicts', async () => {
    setup({ d: { ...donation, remaining: 10 } });
    const res = await srv.post('/allocations', body);
    assert.deepEqual(res.body.error.details, { requested: 25, donation_remaining: 10, request_outstanding: 60 });
  });
});

describe('PATCH /allocations/:id/status', () => {
  function setupAlloc(status) {
    fakeDb.on(Q.LOCK_ALLOCATION, status ? [{ allocation_id: 5, status, donation_id: 11, request_id: 22 }] : []);
    fakeDb.on(Q.UPDATE_ALLOCATION_STATUS, (p) => [{ allocation_id: p[0], status: p[1] }]);
    fakeDb.on(Q.REFRESH_DONATION_STATUS, [{ status: 'fully_allocated' }]);
    fakeDb.on(Q.REFRESH_REQUEST_STATUS, [{ status: 'fulfilled' }]);
  }

  for (const [from, to] of [['pending', 'confirmed'], ['confirmed', 'picked_up'], ['picked_up', 'delivered'], ['pending', 'cancelled']]) {
    test(`allows ${from} -> ${to}`, async () => {
      setupAlloc(from);
      const res = await srv.patch('/allocations/5/status', { status: to });
      assert.equal(res.status, 200);
      assert.deepEqual(res.body.data, { allocation_id: 5, status: to });
      assert.deepEqual(res.body.meta, { donation_status: 'fully_allocated', request_status: 'fulfilled' });
    });
  }

  test('409 for a disallowed transition, with the allowed next states', async () => {
    setupAlloc('delivered');
    const res = await srv.patch('/allocations/5/status', { status: 'cancelled' });
    assert.equal(res.status, 409);
    assert.deepEqual(res.body.error.details, { allowed: [] });
    assert.deepEqual(lastTx(), ['BEGIN', 'ROLLBACK']);
  });

  test('404 for an unknown allocation; 400 for an invalid status or id', async () => {
    setupAlloc(null);
    assert.equal((await srv.patch('/allocations/5/status', { status: 'confirmed' })).status, 404);
    assert.equal((await srv.patch('/allocations/5/status', { status: 'eaten' })).status, 400);
    assert.equal((await srv.patch('/allocations/5/status', {})).status, 400);
    assert.equal((await srv.patch('/allocations/x/status', { status: 'confirmed' })).status, 400);
  });
});
