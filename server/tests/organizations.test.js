// HTTP tests for /organizations routes (Q1 directory search, organization
// detail, Q3 donor summary), including input validation.
const fakeDb = require('./helpers/fake-db');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const srv = require('./helpers/server');
const Q = require('../src/queries');

before(srv.start);
after(srv.stop);
beforeEach(fakeDb.reset);

const ORG = { organization_id: 5, organization_name: 'Philabundance', organization_type: 'both', status: 'active' };

describe('GET /organizations (Q1)', () => {
  test('passes validated filters and paging to the query and strips total_count', async () => {
    fakeDb.on(Q.Q1_ORGANIZATIONS, [{ ...ORG, total_count: 45 }]);
    const r = await srv.get('/organizations?role=DONOR&status=active&zip=19104&search=%20phil%20&page=3&page_size=10');
    assert.equal(r.status, 200);
    assert.deepEqual(fakeDb.paramsOf(Q.Q1_ORGANIZATIONS), ['donor', 'active', '19104', 'phil', 10, 20]);
    assert.equal(r.body.data[0].total_count, undefined);
    assert.deepEqual(r.body.meta, { page: 3, page_size: 10, total: 45, total_pages: 5 });
  });

  test('uses defaults and reports zero results', async () => {
    fakeDb.on(Q.Q1_ORGANIZATIONS, []);
    const r = await srv.get('/organizations');
    assert.deepEqual(fakeDb.paramsOf(Q.Q1_ORGANIZATIONS), [null, null, null, null, 20, 0]);
    assert.deepEqual(r.body.meta, { page: 1, page_size: 20, total: 0, total_pages: 0 });
  });

  for (const [qs, msg] of [
    ['role=admin', /'role' must be one of/],
    ['zip=123', /5-digit/],
    ['page=0', /'page' must be >= 1/],
    ['page_size=500', /<= 100/],
    [`search=${'a'.repeat(101)}`, /at most 100/],
  ]) {
    test(`rejects ${qs.slice(0, 20)} with 400`, async () => {
      const r = await srv.get(`/organizations?${qs}`);
      assert.equal(r.status, 400);
      assert.match(r.body.error.message, msg);
      assert.equal(fakeDb.calls.length, 0, 'no query runs for invalid input');
    });
  }
});

describe('GET /organizations/:id', () => {
  test('returns one organization', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, [ORG]);
    const r = await srv.get('/organizations/5');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.data, ORG);
  });

  test('404 for an unknown id, 400 for a non-numeric id', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, []);
    assert.equal((await srv.get('/organizations/999999')).status, 404);
    assert.equal((await srv.get('/organizations/abc')).status, 400);
  });
});

describe('GET /organizations/:id/donation-summary (Q3)', () => {
  test('returns per-category rows with totals in meta', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, [ORG]);
    fakeDb.on(Q.Q3_DONOR_SUMMARY, [
      { category_name: 'Bread', donations: 3, servings_donated: 120 },
      { category_name: 'Produce', donations: 2, servings_donated: 80 },
    ]);
    const r = await srv.get('/organizations/5/donation-summary');
    assert.equal(r.status, 200);
    assert.deepEqual(r.body.meta, {
      organization_id: 5, organization_name: 'Philabundance', total_donations: 5, total_servings_donated: 200,
    });
  });

  test('404 when the organization does not exist', async () => {
    fakeDb.on(Q.ORGANIZATION_BY_ID, []);
    const r = await srv.get('/organizations/77/donation-summary');
    assert.equal(r.status, 404);
    assert.match(r.body.error.message, /Organization 77 not found/);
  });
});
