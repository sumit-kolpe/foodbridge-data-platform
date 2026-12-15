// In-memory response cache for read-heavy routes.
// The analytics queries aggregate whole tables, so their results change only
// when data is written. Responses are cached per URL (path + query string) for
// CACHE_TTL_SECONDS, and the whole cache is cleared after every successful
// POST / PATCH so users never see stale numbers after their own changes.
const TTL_MS = (Number(process.env.CACHE_TTL_SECONDS) || 300) * 1000;
const store = new Map();
const stats = { hits: 0, misses: 0, clears: 0 };

function get(key) {
  const e = store.get(key);
  if (!e) return undefined;
  if (Date.now() > e.expires) {
    store.delete(key);
    return undefined;
  }
  return e.body;
}

function clear() {
  store.clear();
  stats.clears += 1;
}

/** Route middleware: serve from cache (X-Cache: HIT) or run the handler and cache its 200 response. */
function cached(req, res, next) {
  if (process.env.CACHE_DISABLED === 'true') return next();
  const key = req.originalUrl || req.url;
  const hit = get(key);
  if (hit !== undefined) {
    stats.hits += 1;
    res.set('X-Cache', 'HIT');
    return res.json(hit);
  }
  stats.misses += 1;
  res.set('X-Cache', 'MISS');
  const send = res.json.bind(res);
  res.json = (body) => {
    if (res.statusCode === 200) store.set(key, { body, expires: Date.now() + TTL_MS });
    return send(body);
  };
  return next();
}

/** App middleware: any successful write invalidates all cached reads. */
function invalidateOnWrite(req, res, next) {
  if (req.method !== 'GET') {
    res.on('finish', () => {
      if (res.statusCode < 400) clear();
    });
  }
  next();
}

function info() {
  return { entries: store.size, ttl_seconds: TTL_MS / 1000, ...stats };
}

module.exports = { cached, invalidateOnWrite, clear, info };
