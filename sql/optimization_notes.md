# Query optimization

## Results on AWS RDS (PostgreSQL 16)

`EXPLAIN (ANALYZE)` execution time, median of 3 runs, on the same 469,440 rows. The scripts are in `sql/benchmarks/`.

| Query | Before | After | Speedup | Change |
|---|---:|---:|---:|---|
| Q10 avoidable food loss | 113,516 ms | 18.5 ms | 6,140x | Covering indexes |
| Q12 structurally unmet demand | 178,666 ms | 216.8 ms | 824x | Query rewrite and indexes |
| Q11 fully served recipients | 6,931 ms | 346.3 ms | 20x | Composite indexes |
| Q7 monthly fulfillment | 323.4 ms | 267.8 ms | none | Served from the API cache in 4.5 ms |
| Q8 donor leaderboard | 459.0 ms | 497.9 ms | none | Served from the API cache in 3.2 ms |
| Q9 ZIP gaps | 245.2 ms | 246.6 ms | none | Served from the API cache in 2.4 ms |

"Before" means primary key indexes only.

## Why it works

- **Q10** computed a correlated `SUM` over Allocation for every candidate donation and request, and each one scanned all 198K rows. Covering indexes on `Allocation(donation_id)` and `Allocation(request_id)` that include quantity and status turn each scan into an index-only lookup.
- **Q11** uses a double `NOT EXISTS` that probes requests per recipient and category. The index on `RecipientRequest(recipient_org_id, requested_at)` makes each probe a lookup.
- **Q12** referenced a CTE once inside a correlated subquery, so PostgreSQL inlined it and recomputed it for every request. The rewrite in `sql/queries_optimized.sql` marks the CTE `MATERIALIZED`, filters donations early, and replaces the subquery with a join. Both the rewrite and the indexes are needed.
- **Q7 to Q9** aggregate whole tables, so indexes cannot avoid reading every row. The API caches these responses for 5 minutes and clears the cache after every write.

## Check the numbers yourself

1. Run `sql/benchmarks/baseline_q10_q12.sql` and `sql/benchmarks/before_indexes.sql` before creating the indexes. The slow queries take minutes.
2. Run `sql/indexes.sql`.
3. Run `sql/benchmarks/after_indexes.sql`.

The Docker setup creates the indexes on first start. To time the "before" case there, drop the seven `ix_*` indexes first.
