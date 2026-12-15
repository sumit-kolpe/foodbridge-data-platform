// HTTP tests for application-level routes and middleware in src/app.js:
// route index, health check, API docs, cache endpoint, 404 and error handling.
const fakeDb = require('./helpers/fake-db');
const { test, describe, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const srv = require('./helpers/server');
const Q = require('../src/queries');

before(srv.start);
after(srv.stop);
beforeEach(fakeDb.reset);

describe('index, docs and spec', () => {
  test('GET / lists every route and the app clock', async () => {
    const r = await srv.get('/');
    assert.equal(r.status, 200);
    assert.equal(r.body.name, 'FoodBridge API');
    assert.equal(r.body.routes.length, 20);
    assert.match(r.body.as_of, /^2026-11-10 12:0/);
  });

  test('every JSON response carries X-Response-Time', async () => {
    const r = await srv.get('/');
    assert.match(r.headers.get('x-response-time'), /^\d+\.\d$/);
  });

  test('GET /openapi.json returns an OpenAPI 3 document for all routes', async () => {
    const r = await srv.get('/openapi.json');
    assert.equal(r.status, 200);
    assert.match(r.body.openapi, /^3\./);
    assert.ok(Object.keys(r.body.paths).length >= 17);
  });

  test('GET /docs serves the Swagger UI page', async () => {
    const r = await srv.get('/docs');
    assert.equal(r.status, 200);
    assert.match(r.headers.get('content-type'), /text\/html/);
    assert.match(r.text, /SwaggerUIBundle/);
  });
});

describe('health and cache endpoints', () => {
  test('GET /health reports a connected database', async () => {
    fakeDb.on('SELECT COUNT(*) AS organizations FROM Organization', [{ organizations: 1000 }]);
    const r = await srv.get('/health');
    assert.equal(r.status, 200);
    assert.equal(r.body.database, 'connected');
    assert.equal(r.body.organizations, 1000);
    assert.ok(r.body.cache);
  });

  test('GET /health returns 503 when the database is unreachable', async () => {
    fakeDb.on('SELECT COUNT(*) AS organizations FROM Organization', () => { throw new Error('ECONNREFUSED'); });
    const r = await srv.get('/health');
    assert.equal(r.status, 503);
    assert.equal(r.body.database, 'unreachable');
    assert.equal(r.body.message, 'ECONNREFUSED');
  });

  test('POST /cache/clear empties the response cache', async () => {
    fakeDb.on(Q.Q5_KPIS, [{ total_allocations: 1 }]);
    await srv.get('/dashboard/kpis');
    const r = await srv.post('/cache/clear');
    assert.equal(r.status, 200);
    assert.equal(r.body.data.entries, 0);
  });
});

describe('errors', () => {
  test('unknown routes return a JSON 404', async () => {
    const r = await srv.get('/nope');
    assert.equal(r.status, 404);
    assert.deepEqual(r.body.error, { code: 'NOT_FOUND', message: 'No route GET /nope' });
  });

  test('malformed JSON bodies return 400', async () => {
    const r = await srv.post('/donations', undefined, { raw: '{"donor_org_id": ' });
    assert.equal(r.status, 400);
    assert.equal(r.body.error.message, 'Request body is not valid JSON');
  });

  test('unexpected errors return a generic 500 without leaking details', async (t) => {
    t.mock.method(console, 'error', () => {});
    fakeDb.on(Q.CATEGORIES, () => { throw new Error('relation does not exist'); });
    const r = await srv.get('/categories');
    assert.equal(r.status, 500);
    assert.deepEqual(r.body.error, { code: 'INTERNAL_ERROR', message: 'Unexpected server error' });
  });
});
