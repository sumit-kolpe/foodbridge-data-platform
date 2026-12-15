// HTTP tests for the dashboard, categories and analytics routes (Q5-Q12),
// including the response cache: first call MISS, repeat call HIT, and the
// cache being cleared by a successful write.
const fakeDb = require('./helpers/fake-db');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const srv = require('./helpers/server');
const Q = require('../src/queries');

before(srv.start);
after(srv.stop);
beforeEach(async () => {
  fakeDb.reset();
  await srv.post('/cache/clear');
});

describe('dashboard and categories', () => {
  test('GET /dashboard/kpis (Q5): MISS then HIT, query runs once', async () => {
    fakeDb.on(Q.Q5_KPIS, [{ servings_delivered: 6370644 }]);
    const first = await srv.get('/dashboard/kpis');
    const second = await srv.get('/dashboard/kpis');
    assert.equal(first.headers.get('x-cache'), 'MISS');
    assert.equal(second.headers.get('x-cache'), 'HIT');
    assert.deepEqual(second.body.data, { servings_delivered: 6370644 });
    assert.equal(fakeDb.calls.filter((c) => c.sql === Q.Q5_KPIS).length, 1);
  });

  test('a successful write clears cached analytics', async () => {
    fakeDb.on(Q.Q5_KPIS, [{ servings_delivered: 1 }]);
    await srv.get('/dashboard/kpis');
    fakeDb.on(Q.LOCK_ALLOCATION, [{ allocation_id: 1, status: 'pending', donation_id: 1, request_id: 1 }]);
    fakeDb.on(Q.UPDATE_ALLOCATION_STATUS, [{ allocation_id: 1, status: 'confirmed' }]);
    fakeDb.on(Q.REFRESH_DONATION_STATUS, [{ status: 'available' }]);
    fakeDb.on(Q.REFRESH_REQUEST_STATUS, [{ status: 'open' }]);
    assert.equal((await srv.patch('/allocations/1/status', { status: 'confirmed' })).status, 200);
    const after = await srv.get('/dashboard/kpis');
    assert.equal(after.headers.get('x-cache'), 'MISS');
  });

  test('GET /categories lists categories', async () => {
    fakeDb.on(Q.CATEGORIES, [{ category_id: 1, category_name: 'Bread' }]);
    const r = await srv.get('/categories');
    assert.equal(r.body.data[0].category_name, 'Bread');
  });

  test('GET /categories/demand (Q6): default 30 days, custom days, bounds checked', async () => {
    fakeDb.on(Q.Q6_CATEGORY_DEMAND, []);
    assert.equal((await srv.get('/categories/demand')).body.meta.days, 30);
    assert.equal((await srv.get('/categories/demand?days=7')).body.meta.days, 7);
    assert.equal((await srv.get('/categories/demand?days=0')).status, 400);
    assert.equal((await srv.get('/categories/demand?days=1000')).status, 400);
  });
});

describe('analytics (Q7-Q12)', () => {
  test('Q7 monthly fulfillment: defaults, explicit range, category filter', async () => {
    fakeDb.on(Q.Q7_MONTHLY_FULFILLMENT, [{ month: '2026-01' }]);
    const d = await srv.get('/analytics/monthly-fulfillment');
    assert.deepEqual(d.body.meta, { from: '2025-01', to: '2026-11', category_id: null });
    await srv.get('/analytics/monthly-fulfillment?category_id=4&from=2025-06&to=2025-12');
    assert.deepEqual(fakeDb.paramsOf(Q.Q7_MONTHLY_FULFILLMENT), [4, '2025-06-01', '2025-12-01']);
  });

  test('Q7 rejects bad months and from > to', async () => {
    assert.equal((await srv.get('/analytics/monthly-fulfillment?from=2025-13')).status, 400);
    const r = await srv.get('/analytics/monthly-fulfillment?from=2026-05&to=2026-01');
    assert.equal(r.status, 400);
    assert.match(r.body.error.message, /'from' must not be after 'to'/);
  });

  test('Q8 donor leaderboard: defaults and validation', async () => {
    fakeDb.on(Q.Q8_DONOR_LEADERBOARD, [{ donor: 'A' }]);
    const r = await srv.get('/analytics/donor-leaderboard');
    assert.deepEqual(r.body.meta, { min_donations: 20, limit: 25 });
    assert.equal((await srv.get('/analytics/donor-leaderboard?min_donations=0')).status, 400);
    assert.equal((await srv.get('/analytics/donor-leaderboard?limit=1000')).status, 400);
  });

  test('Q9 ZIP gaps: default and custom limit', async () => {
    fakeDb.on(Q.Q9_ZIP_GAPS, []);
    assert.equal((await srv.get('/analytics/zip-gaps')).body.meta.limit, 50);
    assert.deepEqual(fakeDb.paramsOf(Q.Q9_ZIP_GAPS), [50]);
    assert.equal((await srv.get('/analytics/zip-gaps?limit=101')).status, 400);
  });

  test('Q10 avoidable loss: clock, window and limit passed to the query', async () => {
    fakeDb.on(Q.Q10_AVOIDABLE_LOSS, [{ avoidable_lost_servings: 10 }]);
    const r = await srv.get('/analytics/avoidable-loss?days=30&limit=10');
    assert.equal(r.status, 200);
    const [now, days, limit] = fakeDb.paramsOf(Q.Q10_AVOIDABLE_LOSS);
    assert.match(now, /^2026-11-10/);
    assert.deepEqual([days, limit], [30, 10]);
    assert.equal((await srv.get('/analytics/avoidable-loss?days=91')).status, 400);
  });

  test('Q11 fully served recipients: count in meta', async () => {
    fakeDb.on(Q.Q11_FULLY_SERVED, [{ organization_id: 1 }, { organization_id: 2 }]);
    const r = await srv.get('/analytics/fully-served-recipients?days=90');
    assert.deepEqual([r.body.meta.days, r.body.meta.count], [90, 2]);
    assert.equal((await srv.get('/analytics/fully-served-recipients?days=x')).status, 400);
  });

  test('Q12 unmet demand: default 14-day window', async () => {
    fakeDb.on(Q.Q12_UNMET_DEMAND, [{ category_name: 'Baby food' }]);
    const r = await srv.get('/analytics/unmet-demand');
    assert.equal(r.body.meta.days, 14);
    assert.equal(r.body.data[0].category_name, 'Baby food');
    assert.equal((await srv.get('/analytics/unmet-demand?days=0')).status, 400);
  });
});
