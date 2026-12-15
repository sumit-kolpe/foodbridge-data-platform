# FoodBridge web app

This is the React front end of FoodBridge, built with **React 18 + Vite + React Router + Recharts**. It talks to the Express API in `../server`.

## Run it

The API must be running first (`cd ../server && npm start`, on port 8080). Then:

```bash
cd client
npm install
npm run dev          # http://localhost:5173
```

The Vite dev server forwards every `/api/...` call to `http://localhost:8080`, so no CORS setup is needed. To point at another API, start it with `API_URL=http://host:port npm run dev`.

Production build: run `npm run build`; it writes static files to `dist/`.

## Pages

| Page | Path | Features | API / query |
|---|---|---|---|
| Dashboard | `/` | Headline delivery figures; donations whose pickup window closes first; category demand chart (7/30/90 days); categories where demand cannot be met | Q5, Q2, Q6, Q12 |
| Donations | `/donations` | Pickup-ready feed with a pickup clock per donation and a category filter; post-surplus-food form | Q2, `POST /donations` |
| Requests | `/requests` | Request-food form; track a request: delivery progress bar and every match with its pickup and delivery times | `POST /requests`, Q4 |
| Allocations | `/allocations` | Match a donation to a request (with server-side rule checks); move each match through confirmed → picked up → delivered, or cancel it | `POST /allocations`, `PATCH /allocations/:id/status`, Q4 |
| Organizations | `/organizations` | Directory search (name, role, status, ZIP) with paging | Q1 |
| Organization detail | `/organizations/:id` | Organization header; for donors, donations by category (chart + table) | `GET /organizations/:id`, Q3 |
| Analytics | `/analytics` | Six tabs: monthly supply/demand/delivered trend (Q7), donor leaderboard (Q8), gaps by ZIP code (Q9), avoidable food loss (Q10), fully served sites (Q11), unmet demand (Q12) | Q7–Q12 |

Server timing and cache status are not shown in the UI; they are returned in the `X-Response-Time` and `X-Cache` response headers (see `npm run benchmark` in `server/`).

## Code layout

| Path | Contents |
|---|---|
| `src/main.jsx`, `src/App.jsx` | Entry point, sidebar navigation, routes |
| `src/api.js` | `fetch` wrapper that also reads the timing and cache headers |
| `src/hooks.js` | `useApi(path)` data-loading hook, API clock |
| `src/format.js` | Number, date and duration formatting |
| `src/components/` | Shared UI: panels, tables, status pills, pickup clock, category dropdown |
| `src/pages/` | One file per page |
| `src/styles.css` | All styles (system fonts, no external requests) |
