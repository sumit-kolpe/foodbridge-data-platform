// Tests production hosting of the React build (src/app.js): static assets,
// index.html for browser page loads, and the /api prefix used by the web app.
const fs = require('node:fs');
const os = require('node:os');
const path = require('node:path');

// A stand-in for client/dist, created before the app is loaded.
const dist = fs.mkdtempSync(path.join(os.tmpdir(), 'fb-dist-'));
fs.mkdirSync(path.join(dist, 'assets'));
fs.writeFileSync(path.join(dist, 'index.html'), '<!DOCTYPE html><div id="root"></div>');
fs.writeFileSync(path.join(dist, 'assets', 'app.js'), 'console.log("app")');
process.env.CLIENT_DIST = dist;

const fakeDb = require('./helpers/fake-db');
const { test, before, after, beforeEach } = require('node:test');
const assert = require('node:assert/strict');
const srv = require('./helpers/server');
const Q = require('../src/queries');

const HTML = 'text/html,application/xhtml+xml';
before(srv.start);
after(async () => {
  await srv.stop();
  fs.rmSync(dist, { recursive: true, force: true });
});
beforeEach(fakeDb.reset);

test('browser page loads of app paths get index.html', async () => {
  for (const url of ['/', '/donations', '/organizations/5']) {
    const r = await srv.get(url, { accept: HTML });
    assert.equal(r.status, 200, url);
    assert.match(r.text, /id="root"/, url);
  }
});

test('static assets are served from the build folder', async () => {
  const r = await srv.get('/assets/app.js');
  assert.equal(r.status, 200);
  assert.match(r.text, /console\.log/);
});

test('/api/... reaches the JSON routes, even from a browser', async () => {
  fakeDb.on(Q.CATEGORIES, [{ category_id: 1, category_name: 'Bread' }]);
  const r = await srv.get('/api/categories', { accept: HTML });
  assert.equal(r.status, 200);
  assert.equal(r.body.data[0].category_name, 'Bread');
  const idx = await srv.get('/api');
  assert.equal(idx.body.name, 'FoodBridge API');
  const q = await srv.get('/api?x=1');
  assert.equal(q.body.name, 'FoodBridge API');
});

test('non-browser requests without /api still get JSON (Swagger UI, smoke test)', async () => {
  fakeDb.on(Q.CATEGORIES, []);
  const r = await srv.get('/categories', { accept: 'application/json' });
  assert.deepEqual(r.body, { data: [] });
  assert.equal((await srv.get('/docs', { accept: HTML })).text.includes('SwaggerUIBundle'), true);
});
