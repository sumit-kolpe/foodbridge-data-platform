# FoodBridge API server

This is the REST API for FoodBridge, built with **Node.js + Express + PostgreSQL** (`pg`). It has 19 routes, one for each of the 12 analytical queries plus 7 auxiliary routes. The full specification is served at `/docs`.

## Run it

```bash
cd server
npm install
cp .env.example .env        # then set the password (foodbridge_local for the Docker database)
npm start                   # http://localhost:8080
```

In another terminal:

```bash
npm run smoke               # calls every read route, prints PASS/FAIL + timings
npm run smoke -- --write    # also tests POST/PATCH (adds a few test rows to the DB)
```

Check that the API can reach the database: `curl http://localhost:8080/health`

## Interactive API docs (Swagger UI)

While the server is running, open **http://localhost:8080/docs**. This works like FastAPI's `/docs` page:

- Every route is grouped by area (Organizations, Donations, Requests, Allocations, Categories, Dashboard, Analytics, Auxiliary), with its parameters, request body and response schema.
- **"Try it out"** is already enabled. Fill in or keep the example values, then click **Execute**. Swagger UI shows the exact `curl` command, the request URL, the response body, the status code and the request duration.
- The raw OpenAPI 3 spec is at **http://localhost:8080/openapi.json**. You can import it into Postman via Import → Link.

POST and PATCH calls really write to the database. The example values chain together: `POST /donations` → `POST /requests` → `POST /allocations` → `PATCH /allocations/{id}/status`. Use the ids returned by each call. Swagger UI's scripts are served locally from the `swagger-ui-dist` package, so the page works offline.

## Unit tests and code coverage

```bash
npm install          # once; installs c8 (coverage tool) as a dev dependency
npm test             # runs the 101 unit tests (Node's built-in test runner)
npm run coverage     # same tests + coverage report; fails if any metric is below 80%
```

The tests need **no database**: `tests/helpers/fake-db.js` replaces `src/db.js` with an in-memory fake, so every route is exercised over real HTTP (the Express app is started on a random port) while each SQL statement returns rows chosen by the test. The pg pool is stubbed for the `db.js` tests themselves.

| Test file | What it covers |
|---|---|
| `tests/http.test.js` | Input validators (`int`, `oneOf`, `text`, `zip`, `timestamp`, `month`), error helpers, `wrap` |
| `tests/cache.test.js` | Response cache: MISS/HIT, TTL expiry, non-200 not cached, disable switch, clear on successful writes |
| `tests/config-db.test.js` | App clock and settings; `query`/`transaction` (COMMIT, ROLLBACK, client release); type parsers |
| `tests/app.test.js` | `/`, `/health` (ok and 503), `/docs`, `/openapi.json`, `/cache/clear`, 404, malformed JSON, 500 handler |
| `tests/organizations.test.js` | Q1 search filters and paging, organization detail, Q3 donor summary, 400/404 cases |
| `tests/donations-requests.test.js` | Q2 feed, POST /donations and POST /requests with every business rule, Q4 tracking |
| `tests/allocations.test.js` | Matching rules (status, deadlines, category, quantity), commit vs rollback, status transitions |
| `tests/analytics.test.js` | Q5–Q12 parameters, defaults and bounds; cache HIT after the first call and invalidation after a write |
| `tests/client-hosting.test.js` | Production hosting: built React app, `index.html` for page loads, `/api` prefix |
| `tests/server.test.js` | Entry point starts the app on the configured port |

Current result: **101 tests passing; coverage 99.9% lines, 97.3% branches, 100% functions** over `src/`. `npm run coverage` also writes an HTML report to `coverage/index.html`.

## Layout

| File | Purpose |
|---|---|
| `src/server.js` | Entry point (starts the HTTP server) |
| `src/app.js` | Express app: middleware, route mounting, 404 + error handler, `/health`, `/docs`, `/openapi.json` |
| `src/openapi.js` | OpenAPI 3 description of all 19 routes (drives Swagger UI) |
| `src/config.js` | Settings from `.env`; the app clock (`now()`) |
| `src/db.js` | `pg` connection pool, `query()` and `transaction()` helpers, type parsing |
| `src/http.js` | Parameter validation (`int`, `oneOf`, `zip`, `timestamp`, `month`) and error types |
| `src/queries.js` | **All SQL**: Q1–Q12 (parameterized versions of sql/queries.sql) + auxiliary statements |
| `src/routes/organizations.js` | `GET /organizations` (Q1), `GET /organizations/:id`, `GET /organizations/:id/donation-summary` (Q3) |
| `src/routes/donations.js` | `GET /donations/available` (Q2), `POST /donations` |
| `src/routes/requests.js` | `POST /requests`, `GET /requests/:id/allocations` (Q4) |
| `src/routes/allocations.js` | `POST /allocations`, `PATCH /allocations/:id/status` (transactions with row locks) |
| `src/routes/analytics.js` | `GET /dashboard/kpis` (Q5), `GET /categories`, `GET /categories/demand` (Q6), `GET /analytics/*` (Q7–Q12) |
| `scripts/smoke-test.js` | End-to-end check of every route |

## Design notes

- **Parameterized SQL only.** User input is passed as `$1, $2, …`, never concatenated into SQL, which prevents SQL injection.
- **Validation first.** Every parameter is checked for type, range and allowed values before any query runs. Bad input returns `400` with a message saying what is wrong.
- **App clock.** The dataset is a snapshot taken at `AS_OF = 2026-11-10 12:00:00`. The API's "now" starts at that moment and advances in real time while the server runs, so "available donations" and "last 14 days" stay meaningful.
- **No over-allocation.** `POST /allocations` locks the donation and request rows (`SELECT … FOR UPDATE`) inside a transaction. It checks the category, deadlines, remaining servings and outstanding need, then inserts the allocation and recomputes both statuses. Two simultaneous claims cannot over-allocate.
- **Status transitions.** Allocations move `pending → confirmed → picked_up → delivered`. They can also be `cancelled` from `pending` or `confirmed`. Any other change returns `409`.
- **Response format.** Successful responses are `{ "data": …, "meta": { … } }`. Errors are `{ "error": { "code", "message", "details"? } }`.
