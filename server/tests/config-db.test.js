// Unit tests for src/config.js (app clock) and src/db.js (query + transaction
// helpers, PostgreSQL type parsers). The pg pool is replaced with a stub, so no
// database connection is made.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const path = require('node:path');
const os = require('node:os');

const CONFIG = path.join(__dirname, '..', 'src', 'config.js');
const DB = path.join(__dirname, '..', 'src', 'db.js');

/**
 * Load a fresh copy of config.js with the given environment overrides.
 * Runs from an empty temp folder so a developer's server/.env is not picked up.
 */
function loadConfig(env) {
  const cwd = process.cwd();
  process.chdir(os.tmpdir());
  const saved = {};
  for (const [k, v] of Object.entries(env)) {
    saved[k] = process.env[k];
    if (v === undefined) delete process.env[k]; else process.env[k] = v;
  }
  delete require.cache[require.resolve(CONFIG)];
  try {
    return require(CONFIG);
  } finally {
    process.chdir(cwd);
    for (const [k, v] of Object.entries(saved)) {
      if (v === undefined) delete process.env[k]; else process.env[k] = v;
    }
  }
}

describe('config', () => {
  test('clock starts at AS_OF and is formatted like the database timestamps', () => {
    const config = loadConfig({ AS_OF: '2026-11-10 12:00:00' });
    assert.match(config.now(), /^2026-11-10 12:00:0\d$/);
    assert.equal(config.asOf, '2026-11-10 12:00:00');
  });

  test('defaults: AS_OF snapshot, port 8080, TLS on', () => {
    const config = loadConfig({ AS_OF: undefined, PORT: undefined, DB_SSL: undefined, DB_PORT: undefined });
    assert.equal(config.asOf, '2026-11-10 12:00:00');
    assert.equal(config.port, 8080);
    assert.equal(config.db.port, 5432);
    assert.deepEqual(config.db.ssl, { rejectUnauthorized: false });
  });

  test('DB_SSL=false disables TLS (local database)', () => {
    const config = loadConfig({ DB_SSL: 'false', PORT: '9000' });
    assert.equal(config.db.ssl, false);
    assert.equal(config.port, 9000);
  });

  test('an invalid AS_OF stops the server from starting', () => {
    assert.throws(() => loadConfig({ AS_OF: 'not-a-date' }), /Invalid AS_OF/);
    loadConfig({}); // leave a valid copy in the module cache
  });
});

describe('db', () => {
  delete require.cache[require.resolve(DB)];
  const db = require(DB);
  const { types } = require('pg');

  test('query() runs a parameterized statement and returns the rows', async () => {
    db.pool.query = async (text, params) => ({ rows: [{ text, params }] });
    const rows = await db.query('SELECT $1', [7]);
    assert.deepEqual(rows, [{ text: 'SELECT $1', params: [7] }]);
    const noParams = await db.query('SELECT 1');
    assert.deepEqual(noParams[0].params, []);
  });

  function stubClient(failOn) {
    const log = [];
    let released = false;
    const client = {
      query: async (sql) => {
        log.push(sql);
        if (sql === failOn) throw new Error('fail');
        return { rows: [] };
      },
      release: () => { released = true; },
    };
    db.pool.connect = async () => client;
    return { log, isReleased: () => released };
  }

  test('transaction() commits and returns the callback value', async () => {
    const s = stubClient();
    const value = await db.transaction(async (client) => {
      await client.query('INSERT');
      return 'done';
    });
    assert.equal(value, 'done');
    assert.deepEqual(s.log, ['BEGIN', 'INSERT', 'COMMIT']);
    assert.equal(s.isReleased(), true);
  });

  test('transaction() rolls back and rethrows on error, and always releases the client', async () => {
    const s = stubClient('INSERT');
    await assert.rejects(db.transaction((client) => client.query('INSERT')), /fail/);
    assert.deepEqual(s.log, ['BEGIN', 'INSERT', 'ROLLBACK']);
    assert.equal(s.isReleased(), true);
  });

  test('type parsers: BIGINT and NUMERIC become numbers, TIMESTAMP keeps its text', () => {
    assert.equal(types.getTypeParser(20)('42'), 42);
    assert.equal(types.getTypeParser(20)(null), null);
    assert.equal(types.getTypeParser(1700)('3.5'), 3.5);
    assert.equal(types.getTypeParser(1700)(null), null);
    assert.equal(types.getTypeParser(1114)('2026-11-10 12:00:00'), '2026-11-10T12:00:00');
    assert.equal(types.getTypeParser(1114)(null), null);
  });
});
