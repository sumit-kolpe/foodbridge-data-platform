// Test double for src/db.js.
// Installs itself in Node's module cache *before* the app is loaded, so every
// route that calls db.query / db.transaction talks to this fake instead of PostgreSQL.
// Tests register a result per SQL statement (keyed by the exact text exported
// from src/queries.js) and can inspect which statements ran with which params.
const path = require('node:path');

const DB_PATH = require.resolve(path.join(__dirname, '..', '..', 'src', 'db.js'));

const handlers = new Map();
const calls = [];

/** Register what a statement returns: an array of rows, or a function (params) => rows (may throw). */
function on(sql, result) {
  handlers.set(sql, result);
}

function run(sql, params) {
  calls.push({ sql, params });
  if (!handlers.has(sql)) {
    throw new Error(`Unexpected SQL in test: ${String(sql).trim().slice(0, 60)}`);
  }
  const h = handlers.get(sql);
  return typeof h === 'function' ? h(params) : h;
}

const fake = {
  pool: { end: async () => {} },
  async query(sql, params = []) {
    return run(sql, params);
  },
  async transaction(fn) {
    calls.push({ sql: 'BEGIN', params: [] });
    const client = { query: async (sql, params = []) => ({ rows: run(sql, params) }) };
    try {
      const value = await fn(client);
      calls.push({ sql: 'COMMIT', params: [] });
      return value;
    } catch (err) {
      calls.push({ sql: 'ROLLBACK', params: [] });
      throw err;
    }
  },
};

require.cache[DB_PATH] = {
  id: DB_PATH, filename: DB_PATH, loaded: true, exports: fake,
};

/** Forget all registered results and recorded calls (call in beforeEach). */
function reset() {
  handlers.clear();
  calls.length = 0;
}

/** Params of the last call to a given statement. */
function paramsOf(sql) {
  const hit = [...calls].reverse().find((c) => c.sql === sql);
  return hit ? hit.params : undefined;
}

module.exports = { on, reset, calls, paramsOf, fake };
