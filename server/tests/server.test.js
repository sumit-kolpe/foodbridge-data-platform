// Tests the entry point (src/server.js): it starts the app on the configured
// port and logs where it is listening. app.listen is stubbed so no port is used.
require('./helpers/fake-db');
const { test } = require('node:test');
const assert = require('node:assert/strict');

test('server.js starts the app on config.port and logs the clock', (t) => {
  const app = require('../src/app');
  const config = require('../src/config');
  let port;
  t.mock.method(app, 'listen', (p, cb) => { port = p; cb(); });
  const log = t.mock.method(console, 'log', () => {});
  require('../src/server');
  assert.equal(port, config.port);
  assert.equal(log.mock.callCount(), 3);
  assert.match(log.mock.calls[0].arguments[0], /listening on http:\/\/localhost:/);
});
