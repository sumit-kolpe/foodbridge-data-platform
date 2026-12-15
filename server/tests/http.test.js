// Unit tests for the request-validation helpers in src/http.js.
const { test, describe } = require('node:test');
const assert = require('node:assert/strict');
const {
  ApiError, bad, notFound, conflict, wrap, int, oneOf, text, zip, timestamp, month,
} = require('../src/http');

/** Assert that fn throws a 400 ApiError whose message matches re. */
const throws400 = (fn, re) => assert.throws(fn, (e) => e instanceof ApiError && e.status === 400 && re.test(e.message));

describe('error helpers', () => {
  test('bad / notFound / conflict carry status, code and details', () => {
    assert.deepEqual([bad('x').status, bad('x').code], [400, 'BAD_REQUEST']);
    assert.deepEqual([notFound('x').status, notFound('x').code], [404, 'NOT_FOUND']);
    const c = conflict('x', { a: 1 });
    assert.deepEqual([c.status, c.code, c.details], [409, 'CONFLICT', { a: 1 }]);
    assert.ok(c instanceof Error);
  });

  test('wrap forwards async errors to next()', async () => {
    const err = new Error('boom');
    let received;
    await wrap(async () => { throw err; })({}, {}, (e) => { received = e; });
    assert.equal(received, err);
  });

  test('wrap does not call next() on success', async () => {
    let called = false;
    await wrap(async () => 'ok')({}, {}, () => { called = true; });
    assert.equal(called, false);
  });
});

describe('int()', () => {
  test('parses integers, including negative ones', () => {
    assert.equal(int('42', 'n'), 42);
    assert.equal(int(7, 'n'), 7);
    assert.equal(int('-3', 'n'), -3);
  });
  test('returns default or null when missing', () => {
    assert.equal(int(undefined, 'n', { def: 5 }), 5);
    assert.equal(int('', 'n'), null);
    assert.equal(int(null, 'n'), null);
  });
  test('rejects missing required, non-integers and out-of-range values', () => {
    throws400(() => int(undefined, 'n', { required: true }), /'n' is required/);
    throws400(() => int('abc', 'n'), /must be an integer/);
    throws400(() => int('1.5', 'n'), /must be an integer/);
    throws400(() => int('0', 'n', { min: 1 }), />= 1/);
    throws400(() => int('101', 'n', { max: 100 }), /<= 100/);
  });
});

describe('oneOf()', () => {
  test('accepts allowed values case-insensitively', () => {
    assert.equal(oneOf('DONOR', 'role', ['donor', 'recipient']), 'donor');
  });
  test('default / null when missing; required and invalid values rejected', () => {
    assert.equal(oneOf(undefined, 'role', ['a'], { def: 'a' }), 'a');
    assert.equal(oneOf('', 'role', ['a']), null);
    throws400(() => oneOf(undefined, 'role', ['a'], { required: true }), /required/);
    throws400(() => oneOf('x', 'role', ['a', 'b']), /one of: a, b/);
  });
});

describe('text()', () => {
  test('trims, empties to null, enforces max length and required', () => {
    assert.equal(text('  bread  ', 's'), 'bread');
    assert.equal(text('   ', 's'), null);
    assert.equal(text(undefined, 's'), null);
    throws400(() => text(undefined, 's', { required: true }), /required/);
    throws400(() => text('x'.repeat(6), 's', { max: 5 }), /at most 5/);
  });
});

describe('zip()', () => {
  test('accepts 5-digit ZIPs, null when missing, rejects others', () => {
    assert.equal(zip('19104'), '19104');
    assert.equal(zip(19104), '19104');
    assert.equal(zip(undefined), null);
    throws400(() => zip('1910'), /5-digit/);
    throws400(() => zip('19104-1234', 'postal'), /'postal'/);
  });
});

describe('timestamp()', () => {
  test('normalizes space or T separator and optional seconds', () => {
    assert.equal(timestamp('2026-11-10 12:00', 't'), '2026-11-10 12:00:00');
    assert.equal(timestamp('2026-11-10T12:00:30', 't'), '2026-11-10 12:00:30');
  });
  test('default / null when missing; rejects required-missing and invalid values', () => {
    assert.equal(timestamp(undefined, 't', { def: 'D' }), 'D');
    assert.equal(timestamp('', 't'), null);
    throws400(() => timestamp(undefined, 't', { required: true }), /required/);
    throws400(() => timestamp('tomorrow', 't'), /timestamp like/);
    throws400(() => timestamp('2026-13-45 99:99', 't'), /timestamp like/);
  });
});

describe('month()', () => {
  test('returns first day of month; default/null when missing; rejects bad months', () => {
    assert.equal(month('2026-03', 'm'), '2026-03-01');
    assert.equal(month(undefined, 'm', { def: '2025-01-01' }), '2025-01-01');
    assert.equal(month('', 'm'), null);
    throws400(() => month('2026-13', 'm'), /month like/);
    throws400(() => month('March', 'm'), /month like/);
  });
});
