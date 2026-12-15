// Starts the Express app on a random free port for HTTP-level tests and
// returns a small fetch-based client. Must be required AFTER ./fake-db.
process.env.CACHE_DISABLED = 'false';
process.env.AS_OF = '2026-11-10 12:00:00';
// Don't serve a locally built client/dist unless a test asks for it.
if (!process.env.CLIENT_DIST) process.env.CLIENT_DIST = require('node:path').join(__dirname, 'no-client-build');

const app = require('../../src/app');

let server;
let base;

/** Start the server once per test file. */
async function start() {
  if (server) return base;
  await new Promise((resolve) => {
    server = app.listen(0, '127.0.0.1', resolve);
  });
  base = `http://127.0.0.1:${server.address().port}`;
  return base;
}

async function stop() {
  if (!server) return;
  await new Promise((resolve) => server.close(resolve));
  server = undefined;
}

/**
 * Make a request and parse JSON when possible.
 * @returns {Promise<{status:number, body:any, headers:Headers, text:string}>}
 */
async function request(method, url, body, { raw, accept } = {}) {
  const opts = { method, headers: accept ? { Accept: accept } : {} };
  if (raw !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = raw;
  } else if (body !== undefined) {
    opts.headers['Content-Type'] = 'application/json';
    opts.body = JSON.stringify(body);
  }
  const res = await fetch(base + url, opts);
  const text = await res.text();
  let parsed;
  try { parsed = JSON.parse(text); } catch { parsed = undefined; }
  return { status: res.status, body: parsed, headers: res.headers, text };
}

const get = (url, opts) => request('GET', url, undefined, opts);
const post = (url, body, opts) => request('POST', url, body, opts);
const patch = (url, body) => request('PATCH', url, body);

module.exports = { app, start, stop, get, post, patch, request };
