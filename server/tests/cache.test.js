// Unit tests for the in-memory response cache (src/cache.js).
const { test, describe, beforeEach, afterEach } = require('node:test');
const assert = require('node:assert/strict');
const { EventEmitter } = require('node:events');

process.env.CACHE_DISABLED = 'false';
const cache = require('../src/cache');

/** Minimal Express-like request/response pair. */
function mock(url = '/analytics/zip-gaps?limit=5', method = 'GET') {
  const req = { originalUrl: url, url, method };
  const res = new EventEmitter();
  res.statusCode = 200;
  res.headers = {};
  res.sent = undefined;
  res.set = (k, v) => { res.headers[k] = v; return res; };
  res.json = (body) => { res.sent = body; return res; };
  return { req, res };
}

describe('cached middleware', () => {
  beforeEach(() => cache.clear());
  afterEach(() => { delete process.env.CACHE_DISABLED; process.env.CACHE_DISABLED = 'false'; });

  test('first call is a MISS and stores the 200 response; second call is a HIT', () => {
    const a = mock();
    let nextCalled = false;
    cache.cached(a.req, a.res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    assert.equal(a.res.headers['X-Cache'], 'MISS');
    a.res.json({ data: [1, 2] }); // the route handler responds

    const b = mock();
    cache.cached(b.req, b.res, () => assert.fail('handler must not run on a hit'));
    assert.equal(b.res.headers['X-Cache'], 'HIT');
    assert.deepEqual(b.res.sent, { data: [1, 2] });
  });

  test('non-200 responses are not cached', () => {
    const a = mock('/x');
    cache.cached(a.req, a.res, () => {});
    a.res.statusCode = 400;
    a.res.json({ error: 'bad' });
    const b = mock('/x');
    let ran = false;
    cache.cached(b.req, b.res, () => { ran = true; });
    assert.equal(ran, true);
  });

  test('uses req.url when originalUrl is missing', () => {
    const a = mock('/y');
    delete a.req.originalUrl;
    cache.cached(a.req, a.res, () => {});
    a.res.json({ ok: 1 });
    const b = mock('/y');
    cache.cached(b.req, b.res, () => assert.fail('should hit'));
    assert.deepEqual(b.res.sent, { ok: 1 });
  });

  test('entries expire after the TTL', (t) => {
    const a = mock('/ttl');
    cache.cached(a.req, a.res, () => {});
    a.res.json({ v: 1 });
    const realNow = Date.now;
    t.after(() => { Date.now = realNow; });
    Date.now = () => realNow() + 10 * 60 * 1000; // 10 minutes later (TTL is 5)
    const b = mock('/ttl');
    let ran = false;
    cache.cached(b.req, b.res, () => { ran = true; });
    assert.equal(ran, true);
    assert.equal(b.res.headers['X-Cache'], 'MISS');
  });

  test('CACHE_DISABLED=true bypasses the cache', () => {
    process.env.CACHE_DISABLED = 'true';
    const a = mock('/off');
    let ran = false;
    cache.cached(a.req, a.res, () => { ran = true; });
    assert.equal(ran, true);
    assert.equal(a.res.headers['X-Cache'], undefined);
  });
});

describe('invalidateOnWrite / clear / info', () => {
  beforeEach(() => cache.clear());

  function fill() {
    const a = mock('/fill');
    cache.cached(a.req, a.res, () => {});
    a.res.json({ v: 1 });
    assert.equal(cache.info().entries, 1);
  }

  test('a successful POST clears the cache when the response finishes', () => {
    fill();
    const w = mock('/donations', 'POST');
    let nextCalled = false;
    cache.invalidateOnWrite(w.req, w.res, () => { nextCalled = true; });
    assert.equal(nextCalled, true);
    w.res.statusCode = 201;
    w.res.emit('finish');
    assert.equal(cache.info().entries, 0);
  });

  test('a failed write keeps the cache', () => {
    fill();
    const w = mock('/donations', 'POST');
    cache.invalidateOnWrite(w.req, w.res, () => {});
    w.res.statusCode = 409;
    w.res.emit('finish');
    assert.equal(cache.info().entries, 1);
  });

  test('GET requests never clear the cache', () => {
    fill();
    const r = mock('/fill', 'GET');
    cache.invalidateOnWrite(r.req, r.res, () => {});
    r.res.emit('finish');
    assert.equal(cache.info().entries, 1);
  });

  test('info() reports size, TTL and counters', () => {
    const before = cache.info();
    cache.clear();
    const after = cache.info();
    assert.equal(after.entries, 0);
    assert.equal(after.ttl_seconds, 300);
    assert.equal(after.clears, before.clears + 1);
    assert.ok('hits' in after && 'misses' in after);
  });
});
