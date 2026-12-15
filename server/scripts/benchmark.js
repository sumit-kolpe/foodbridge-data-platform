// Measures end-to-end response times of the application's routes:
// first call after clearing the cache (MISS = query runs on the database) and
// the average of the following cached calls (HIT).
//   node scripts/benchmark.js            (server must be running)
//   BASE_URL=http://localhost:8080 RUNS=5 node scripts/benchmark.js
const BASE = process.env.BASE_URL || 'http://localhost:8080';
const RUNS = Number(process.env.RUNS) || 5;

const ROUTES = [
  ['R1  organizations (Q1)', '/organizations?role=recipient&status=active&search=church'],
  ['R2  available donations (Q2)', '/donations/available?limit=50'],
  ['R3  donor summary (Q3)', '/organizations/400/donation-summary'],
  ['R4  request allocations (Q4)', '/requests/100006/allocations'],
  ['R5  dashboard KPIs (Q5)', '/dashboard/kpis'],
  ['R6  category demand (Q6)', '/categories/demand?days=30'],
  ['R7  monthly fulfillment (Q7)', '/analytics/monthly-fulfillment?from=2025-01&to=2026-11'],
  ['R8  donor leaderboard (Q8)', '/analytics/donor-leaderboard?min_donations=20&limit=25'],
  ['R9  ZIP gaps (Q9)', '/analytics/zip-gaps?limit=50'],
  ['R10 avoidable loss (Q10)', '/analytics/avoidable-loss?days=14&limit=25'],
  ['R11 fully served (Q11)', '/analytics/fully-served-recipients?days=180'],
  ['R12 unmet demand (Q12)', '/analytics/unmet-demand?days=14'],
];

async function timed(path) {
  const t0 = performance.now();
  const res = await fetch(BASE + path);
  await res.json();
  return {
    status: res.status,
    client: performance.now() - t0,
    server: Number(res.headers.get('x-response-time')),
    cache: res.headers.get('x-cache') || '-',
  };
}

(async () => {
  await fetch(BASE + '/cache/clear', { method: 'POST' });
  console.log(`Benchmark against ${BASE} (${RUNS} cached runs per route)\n`);
  console.log('Route                           | 1st call (ms) | cache | cached avg (ms) | cache');
  console.log('--------------------------------|---------------|-------|-----------------|------');
  for (const [name, path] of ROUTES) {
    const first = await timed(path);
    const rest = [];
    for (let i = 0; i < RUNS; i += 1) rest.push(await timed(path));
    const avg = rest.reduce((s, r) => s + r.client, 0) / rest.length;
    console.log(`${name.padEnd(32)}| ${first.client.toFixed(1).padStart(13)} | ${first.cache.padEnd(5)} |`
      + ` ${avg.toFixed(1).padStart(15)} | ${rest[0].cache}`);
  }
  console.log('\nTimes are client-observed (request sent -> JSON parsed). Routes without "HIT" are not cached by design.');
})().catch((e) => {
  console.error('Could not reach the API:', e.message);
  process.exit(1);
});
