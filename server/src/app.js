// Express application: middleware, route mounting, error handling.
const fs = require('fs');
const path = require('path');
const express = require('express');
const cors = require('cors');
const db = require('./db');
const config = require('./config');
const { ApiError } = require('./http');
const cache = require('./cache');
const { dashboard, categories, analytics } = require('./routes/analytics');

const app = express();

// The web app calls the API under /api/... (the Vite dev server strips this prefix;
// in production this server does it), so /api/organizations and /organizations
// reach the same route.
app.use((req, res, next) => {
  if (req.url === '/api' || req.url.startsWith('/api/') || req.url.startsWith('/api?')) {
    req.url = req.url.slice(4) || '/';
    if (req.url.startsWith('?')) req.url = `/${req.url}`;
  }
  next();
});
app.use(cors({ exposedHeaders: ['X-Cache', 'X-Response-Time'] }));
app.use(express.json());

// Every JSON response reports how long the server took (milliseconds).
app.use((req, res, next) => {
  const t0 = process.hrtime.bigint();
  const send = res.json.bind(res);
  res.json = (body) => {
    res.set('X-Response-Time', (Number(process.hrtime.bigint() - t0) / 1e6).toFixed(1));
    return send(body);
  };
  next();
});
app.use(cache.invalidateOnWrite);

// ---------- Interactive API docs (Swagger UI, like FastAPI's /docs) ----------
const openapi = require('./openapi')('/');
app.get('/openapi.json', (req, res) => res.json(openapi));

// Swagger UI assets: served from the local swagger-ui-dist package (works offline and
// behind firewalls that block CDNs); falls back to a CDN only if the package is missing.
let SWAGGER_UI = 'https://unpkg.com/swagger-ui-dist@5.17.14';
try {
  const swaggerDir = require('swagger-ui-dist').getAbsoluteFSPath();
  app.use('/docs-assets', express.static(swaggerDir, { index: false }));
  SWAGGER_UI = '/docs-assets';
} catch (e) {
  console.warn('swagger-ui-dist not installed (run npm install); /docs will load Swagger UI from a CDN');
}
const docsPage = `<!DOCTYPE html>
<html lang="en">
<head>
  <meta charset="utf-8">
  <meta name="viewport" content="width=device-width, initial-scale=1">
  <title>FoodBridge API - Swagger UI</title>
  <link rel="stylesheet" href="${SWAGGER_UI}/swagger-ui.css">
  <style>body { margin: 0; } .topbar { display: none; }</style>
</head>
<body>
  <div id="swagger-ui"></div>
  <script src="${SWAGGER_UI}/swagger-ui-bundle.js"></script>
  <script>
    window.ui = SwaggerUIBundle({
      url: '/openapi.json',
      dom_id: '#swagger-ui',
      deepLinking: true,
      docExpansion: 'list',
      defaultModelsExpandDepth: 0,
      displayRequestDuration: true,   // shows how long each call took
      tryItOutEnabled: true,          // "Try it out" open by default, like FastAPI
      persistAuthorization: false,
    });
  </script>
</body>
</html>`;
app.get('/docs', (req, res) => res.set('Content-Type', 'text/html; charset=utf-8').send(docsPage));

// ---------- Production: serve the built React app (client/dist) from this server ----------
// When client/dist exists (after `npm run build` in client/), the same origin serves
// the web app and the API. Browser page loads (Accept: text/html) of app paths such as
// /donations get index.html so React Router can render them; API calls (made with
// /api/... or without an HTML Accept header) still reach the JSON routes below.
const CLIENT_DIST = process.env.CLIENT_DIST || path.join(__dirname, '..', '..', 'client', 'dist');
const CLIENT_INDEX = path.join(CLIENT_DIST, 'index.html');
if (fs.existsSync(CLIENT_INDEX)) {
  app.use(express.static(CLIENT_DIST, { index: false }));
  app.get('*', (req, res, next) => {
    const wantsPage = (req.get('accept') || '').includes('text/html');
    if (!wantsPage || req.originalUrl.startsWith('/api')) return next();
    return res.sendFile(CLIENT_INDEX);
  });
}

// GET /  - index of all routes (handy in the browser during demos)
app.get('/', (req, res) => {
  res.json({
    name: 'FoodBridge API',
    docs: '/docs (Swagger UI)  |  /openapi.json (OpenAPI 3 spec)',
    as_of: config.now(),
    routes: [
      'GET    /health',
      'POST   /cache/clear',
      'GET    /organizations?role=&status=&zip=&search=&page=&page_size=      (Q1)',
      'GET    /organizations/:id',
      'GET    /organizations/:id/donation-summary                              (Q3)',
      'GET    /donations/available?category_id=&limit=                         (Q2)',
      'POST   /donations',
      'POST   /requests',
      'GET    /requests/:id/allocations                                        (Q4)',
      'POST   /allocations',
      'PATCH  /allocations/:id/status',
      'GET    /categories',
      'GET    /categories/demand?days=                                         (Q6)',
      'GET    /dashboard/kpis                                                  (Q5)',
      'GET    /analytics/monthly-fulfillment?category_id=&from=&to=            (Q7)',
      'GET    /analytics/donor-leaderboard?min_donations=&limit=               (Q8)',
      'GET    /analytics/zip-gaps?limit=                                       (Q9)',
      'GET    /analytics/avoidable-loss?days=&limit=                           (Q10)',
      'GET    /analytics/fully-served-recipients?days=                         (Q11)',
      'GET    /analytics/unmet-demand?days=                                    (Q12)',
    ],
  });
});

// GET /health  (auxiliary) - API and database status
app.get('/health', async (req, res) => {
  try {
    const [row] = await db.query('SELECT COUNT(*) AS organizations FROM Organization');
    res.json({ status: 'ok', database: 'connected', organizations: row.organizations,
      as_of: config.now(), cache: cache.info() });
  } catch (err) {
    res.status(503).json({ status: 'error', database: 'unreachable', message: err.message });
  }
});

// POST /cache/clear  (auxiliary) - empty the response cache (used to demo cold vs cached timings)
app.post('/cache/clear', (req, res) => {
  cache.clear();
  res.json({ data: cache.info() });
});

app.use('/organizations', require('./routes/organizations'));
app.use('/donations', require('./routes/donations'));
app.use('/requests', require('./routes/requests'));
app.use('/allocations', require('./routes/allocations'));
app.use('/categories', categories);
app.use('/dashboard', dashboard);
app.use('/analytics', analytics);

// Unknown route
app.use((req, res) => {
  res.status(404).json({ error: { code: 'NOT_FOUND', message: `No route ${req.method} ${req.path}` } });
});

// Error handler: ApiError -> its status; malformed JSON -> 400; anything else -> 500
// eslint-disable-next-line no-unused-vars
app.use((err, req, res, next) => {
  if (err instanceof ApiError) {
    return res.status(err.status).json({
      error: { code: err.code, message: err.message, ...(err.details ? { details: err.details } : {}) },
    });
  }
  if (err.type === 'entity.parse.failed') {
    return res.status(400).json({ error: { code: 'BAD_REQUEST', message: 'Request body is not valid JSON' } });
  }
  console.error(err);
  res.status(500).json({ error: { code: 'INTERNAL_ERROR', message: 'Unexpected server error' } });
});

module.exports = app;
