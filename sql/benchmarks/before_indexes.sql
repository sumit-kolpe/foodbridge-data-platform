-- =============================================================================
-- FoodBridge - BEFORE optimization: Q7, Q8, Q9, Q11
-- Run this FIRST, while only the primary-key indexes exist (the index list
-- below must show no ix_* rows). Q10 and Q12 'before' were measured on
-- 2026-11-22 (sql/benchmarks/baseline_q10_q12.sql): 113.7 s and 178.3 s.
-- Run as the master user in psql or any SQL client (database foodbridge). Execute each
-- EXPLAIN statement separately (cursor inside, Ctrl+Enter) and record the last
-- output line "Execution Time: ... ms". Parameters = the API's default values.
-- =============================================================================

SET statement_timeout = 0;
SELECT tablename, indexname FROM pg_indexes WHERE schemaname = 'public' ORDER BY 1, 2;

-- Q7 Monthly fulfillment - run 1
EXPLAIN (ANALYZE, BUFFERS)
WITH supply AS (
    SELECT date_trunc('month', donated_at) AS month, category_id,
           SUM(quantity) AS donated
    FROM FoodDonation
    WHERE status <> 'cancelled'
      AND (NULL::int IS NULL OR category_id = NULL::int)
      AND donated_at >= '2025-01-01'::date AND donated_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
), demand AS (
    SELECT date_trunc('month', requested_at) AS month, category_id,
           SUM(requested_quantity) AS requested
    FROM RecipientRequest
    WHERE status <> 'cancelled'
      AND (NULL::int IS NULL OR category_id = NULL::int)
      AND requested_at >= '2025-01-01'::date AND requested_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
), delivered AS (
    SELECT date_trunc('month', r.requested_at) AS month, r.category_id,
           SUM(a.quantity_allocated) AS delivered
    FROM Allocation a
    JOIN RecipientRequest r ON r.request_id = a.request_id
    WHERE a.status = 'delivered'
      AND (NULL::int IS NULL OR r.category_id = NULL::int)
      AND r.requested_at >= '2025-01-01'::date AND r.requested_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
)
SELECT to_char(COALESCE(s.month, dm.month), 'YYYY-MM')       AS month,
       c.category_id, c.category_name,
       COALESCE(s.donated, 0)                                 AS servings_donated,
       COALESCE(dm.requested, 0)                              AS servings_requested,
       COALESCE(dl.delivered, 0)                              AS servings_delivered,
       ROUND(100.0 * COALESCE(dl.delivered, 0) / NULLIF(dm.requested, 0), 1) AS demand_met_pct
FROM supply s
FULL OUTER JOIN demand dm ON dm.month = s.month AND dm.category_id = s.category_id
LEFT JOIN delivered dl
       ON dl.month = COALESCE(s.month, dm.month)
      AND dl.category_id = COALESCE(s.category_id, dm.category_id)
JOIN FoodCategory c ON c.category_id = COALESCE(s.category_id, dm.category_id)
ORDER BY month, c.category_name;

-- Q7 Monthly fulfillment - run 2
EXPLAIN (ANALYZE, BUFFERS)
WITH supply AS (
    SELECT date_trunc('month', donated_at) AS month, category_id,
           SUM(quantity) AS donated
    FROM FoodDonation
    WHERE status <> 'cancelled'
      AND (NULL::int IS NULL OR category_id = NULL::int)
      AND donated_at >= '2025-01-01'::date AND donated_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
), demand AS (
    SELECT date_trunc('month', requested_at) AS month, category_id,
           SUM(requested_quantity) AS requested
    FROM RecipientRequest
    WHERE status <> 'cancelled'
      AND (NULL::int IS NULL OR category_id = NULL::int)
      AND requested_at >= '2025-01-01'::date AND requested_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
), delivered AS (
    SELECT date_trunc('month', r.requested_at) AS month, r.category_id,
           SUM(a.quantity_allocated) AS delivered
    FROM Allocation a
    JOIN RecipientRequest r ON r.request_id = a.request_id
    WHERE a.status = 'delivered'
      AND (NULL::int IS NULL OR r.category_id = NULL::int)
      AND r.requested_at >= '2025-01-01'::date AND r.requested_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
)
SELECT to_char(COALESCE(s.month, dm.month), 'YYYY-MM')       AS month,
       c.category_id, c.category_name,
       COALESCE(s.donated, 0)                                 AS servings_donated,
       COALESCE(dm.requested, 0)                              AS servings_requested,
       COALESCE(dl.delivered, 0)                              AS servings_delivered,
       ROUND(100.0 * COALESCE(dl.delivered, 0) / NULLIF(dm.requested, 0), 1) AS demand_met_pct
FROM supply s
FULL OUTER JOIN demand dm ON dm.month = s.month AND dm.category_id = s.category_id
LEFT JOIN delivered dl
       ON dl.month = COALESCE(s.month, dm.month)
      AND dl.category_id = COALESCE(s.category_id, dm.category_id)
JOIN FoodCategory c ON c.category_id = COALESCE(s.category_id, dm.category_id)
ORDER BY month, c.category_name;

-- Q7 Monthly fulfillment - run 3
EXPLAIN (ANALYZE, BUFFERS)
WITH supply AS (
    SELECT date_trunc('month', donated_at) AS month, category_id,
           SUM(quantity) AS donated
    FROM FoodDonation
    WHERE status <> 'cancelled'
      AND (NULL::int IS NULL OR category_id = NULL::int)
      AND donated_at >= '2025-01-01'::date AND donated_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
), demand AS (
    SELECT date_trunc('month', requested_at) AS month, category_id,
           SUM(requested_quantity) AS requested
    FROM RecipientRequest
    WHERE status <> 'cancelled'
      AND (NULL::int IS NULL OR category_id = NULL::int)
      AND requested_at >= '2025-01-01'::date AND requested_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
), delivered AS (
    SELECT date_trunc('month', r.requested_at) AS month, r.category_id,
           SUM(a.quantity_allocated) AS delivered
    FROM Allocation a
    JOIN RecipientRequest r ON r.request_id = a.request_id
    WHERE a.status = 'delivered'
      AND (NULL::int IS NULL OR r.category_id = NULL::int)
      AND r.requested_at >= '2025-01-01'::date AND r.requested_at < '2026-11-01'::date + INTERVAL '1 month'
    GROUP BY 1, 2
)
SELECT to_char(COALESCE(s.month, dm.month), 'YYYY-MM')       AS month,
       c.category_id, c.category_name,
       COALESCE(s.donated, 0)                                 AS servings_donated,
       COALESCE(dm.requested, 0)                              AS servings_requested,
       COALESCE(dl.delivered, 0)                              AS servings_delivered,
       ROUND(100.0 * COALESCE(dl.delivered, 0) / NULLIF(dm.requested, 0), 1) AS demand_met_pct
FROM supply s
FULL OUTER JOIN demand dm ON dm.month = s.month AND dm.category_id = s.category_id
LEFT JOIN delivered dl
       ON dl.month = COALESCE(s.month, dm.month)
      AND dl.category_id = COALESCE(s.category_id, dm.category_id)
JOIN FoodCategory c ON c.category_id = COALESCE(s.category_id, dm.category_id)
ORDER BY month, c.category_name;

-- Q8 Donor leaderboard - run 1
EXPLAIN (ANALYZE, BUFFERS)
WITH donation_outcome AS (
    SELECT d.donation_id, d.donor_org_id, d.quantity,
           COALESCE(SUM(a.quantity_allocated) FILTER (WHERE a.status = 'delivered'), 0) AS delivered
    FROM FoodDonation d
    LEFT JOIN Allocation a ON a.donation_id = d.donation_id
    WHERE d.status <> 'cancelled'
    GROUP BY d.donation_id, d.donor_org_id, d.quantity
), donor_stats AS (
    SELECT o.organization_id, o.organization_name, o.zip_code,
           COUNT(*)            AS donations,
           SUM(x.quantity)     AS servings_donated,
           SUM(x.delivered)    AS servings_delivered,
           ROUND(100.0 * SUM(x.delivered) / SUM(x.quantity), 1) AS delivery_rate_pct
    FROM donation_outcome x
    JOIN Organization o ON o.organization_id = x.donor_org_id
    GROUP BY o.organization_id, o.organization_name, o.zip_code
    HAVING COUNT(*) >= '20'
)
SELECT RANK() OVER (ORDER BY servings_delivered DESC) AS rank_by_delivered,
       organization_id, organization_name, zip_code, donations,
       servings_donated, servings_delivered, delivery_rate_pct,
       ROUND(delivery_rate_pct - (SELECT 100.0 * SUM(delivered) / SUM(quantity)
                                  FROM donation_outcome), 1) AS vs_platform_pct_points
FROM donor_stats
ORDER BY rank_by_delivered, organization_id
LIMIT '25';

-- Q8 Donor leaderboard - run 2
EXPLAIN (ANALYZE, BUFFERS)
WITH donation_outcome AS (
    SELECT d.donation_id, d.donor_org_id, d.quantity,
           COALESCE(SUM(a.quantity_allocated) FILTER (WHERE a.status = 'delivered'), 0) AS delivered
    FROM FoodDonation d
    LEFT JOIN Allocation a ON a.donation_id = d.donation_id
    WHERE d.status <> 'cancelled'
    GROUP BY d.donation_id, d.donor_org_id, d.quantity
), donor_stats AS (
    SELECT o.organization_id, o.organization_name, o.zip_code,
           COUNT(*)            AS donations,
           SUM(x.quantity)     AS servings_donated,
           SUM(x.delivered)    AS servings_delivered,
           ROUND(100.0 * SUM(x.delivered) / SUM(x.quantity), 1) AS delivery_rate_pct
    FROM donation_outcome x
    JOIN Organization o ON o.organization_id = x.donor_org_id
    GROUP BY o.organization_id, o.organization_name, o.zip_code
    HAVING COUNT(*) >= '20'
)
SELECT RANK() OVER (ORDER BY servings_delivered DESC) AS rank_by_delivered,
       organization_id, organization_name, zip_code, donations,
       servings_donated, servings_delivered, delivery_rate_pct,
       ROUND(delivery_rate_pct - (SELECT 100.0 * SUM(delivered) / SUM(quantity)
                                  FROM donation_outcome), 1) AS vs_platform_pct_points
FROM donor_stats
ORDER BY rank_by_delivered, organization_id
LIMIT '25';

-- Q8 Donor leaderboard - run 3
EXPLAIN (ANALYZE, BUFFERS)
WITH donation_outcome AS (
    SELECT d.donation_id, d.donor_org_id, d.quantity,
           COALESCE(SUM(a.quantity_allocated) FILTER (WHERE a.status = 'delivered'), 0) AS delivered
    FROM FoodDonation d
    LEFT JOIN Allocation a ON a.donation_id = d.donation_id
    WHERE d.status <> 'cancelled'
    GROUP BY d.donation_id, d.donor_org_id, d.quantity
), donor_stats AS (
    SELECT o.organization_id, o.organization_name, o.zip_code,
           COUNT(*)            AS donations,
           SUM(x.quantity)     AS servings_donated,
           SUM(x.delivered)    AS servings_delivered,
           ROUND(100.0 * SUM(x.delivered) / SUM(x.quantity), 1) AS delivery_rate_pct
    FROM donation_outcome x
    JOIN Organization o ON o.organization_id = x.donor_org_id
    GROUP BY o.organization_id, o.organization_name, o.zip_code
    HAVING COUNT(*) >= '20'
)
SELECT RANK() OVER (ORDER BY servings_delivered DESC) AS rank_by_delivered,
       organization_id, organization_name, zip_code, donations,
       servings_donated, servings_delivered, delivery_rate_pct,
       ROUND(delivery_rate_pct - (SELECT 100.0 * SUM(delivered) / SUM(quantity)
                                  FROM donation_outcome), 1) AS vs_platform_pct_points
FROM donor_stats
ORDER BY rank_by_delivered, organization_id
LIMIT '25';

-- Q9 ZIP gaps - run 1
EXPLAIN (ANALYZE, BUFFERS)
WITH request_outstanding AS (
    SELECT r.request_id, r.recipient_org_id,
           r.requested_quantity
             - COALESCE(SUM(a.quantity_allocated) FILTER (WHERE a.status = 'delivered'), 0) AS outstanding
    FROM RecipientRequest r
    LEFT JOIN Allocation a ON a.request_id = r.request_id
    WHERE r.status IN ('open', 'partially_fulfilled', 'expired')
    GROUP BY r.request_id, r.recipient_org_id, r.requested_quantity
), zip_need AS (
    SELECT o.zip_code, SUM(ro.outstanding) AS unmet_servings,
           COUNT(*) FILTER (WHERE ro.outstanding > 0) AS unmet_requests
    FROM request_outstanding ro
    JOIN Organization o ON o.organization_id = ro.recipient_org_id
    WHERE o.zip_code IS NOT NULL
    GROUP BY o.zip_code
), zip_sites AS (
    SELECT zip_code, COUNT(*) AS active_recipient_sites
    FROM Organization
    WHERE status = 'active' AND organization_type IN ('recipient', 'both')
    GROUP BY zip_code
), zip_supply AS (
    SELECT o.zip_code, SUM(d.quantity) AS servings_donated_locally
    FROM FoodDonation d
    JOIN Organization o ON o.organization_id = d.donor_org_id
    GROUP BY o.zip_code
)
SELECT RANK() OVER (ORDER BY n.unmet_servings::numeric
                    / GREATEST(COALESCE(s.active_recipient_sites, 0), 1) DESC) AS gap_rank,
       n.zip_code, n.unmet_servings, n.unmet_requests,
       COALESCE(s.active_recipient_sites, 0)          AS active_recipient_sites,
       COALESCE(sp.servings_donated_locally, 0)        AS servings_donated_locally,
       ROUND(n.unmet_servings::numeric / GREATEST(COALESCE(s.active_recipient_sites, 0), 1), 0)
                                                       AS unmet_per_site
FROM zip_need n
LEFT JOIN zip_sites s  ON s.zip_code = n.zip_code
LEFT JOIN zip_supply sp ON sp.zip_code = n.zip_code
ORDER BY gap_rank, n.zip_code
LIMIT '50';

-- Q9 ZIP gaps - run 2
EXPLAIN (ANALYZE, BUFFERS)
WITH request_outstanding AS (
    SELECT r.request_id, r.recipient_org_id,
           r.requested_quantity
             - COALESCE(SUM(a.quantity_allocated) FILTER (WHERE a.status = 'delivered'), 0) AS outstanding
    FROM RecipientRequest r
    LEFT JOIN Allocation a ON a.request_id = r.request_id
    WHERE r.status IN ('open', 'partially_fulfilled', 'expired')
    GROUP BY r.request_id, r.recipient_org_id, r.requested_quantity
), zip_need AS (
    SELECT o.zip_code, SUM(ro.outstanding) AS unmet_servings,
           COUNT(*) FILTER (WHERE ro.outstanding > 0) AS unmet_requests
    FROM request_outstanding ro
    JOIN Organization o ON o.organization_id = ro.recipient_org_id
    WHERE o.zip_code IS NOT NULL
    GROUP BY o.zip_code
), zip_sites AS (
    SELECT zip_code, COUNT(*) AS active_recipient_sites
    FROM Organization
    WHERE status = 'active' AND organization_type IN ('recipient', 'both')
    GROUP BY zip_code
), zip_supply AS (
    SELECT o.zip_code, SUM(d.quantity) AS servings_donated_locally
    FROM FoodDonation d
    JOIN Organization o ON o.organization_id = d.donor_org_id
    GROUP BY o.zip_code
)
SELECT RANK() OVER (ORDER BY n.unmet_servings::numeric
                    / GREATEST(COALESCE(s.active_recipient_sites, 0), 1) DESC) AS gap_rank,
       n.zip_code, n.unmet_servings, n.unmet_requests,
       COALESCE(s.active_recipient_sites, 0)          AS active_recipient_sites,
       COALESCE(sp.servings_donated_locally, 0)        AS servings_donated_locally,
       ROUND(n.unmet_servings::numeric / GREATEST(COALESCE(s.active_recipient_sites, 0), 1), 0)
                                                       AS unmet_per_site
FROM zip_need n
LEFT JOIN zip_sites s  ON s.zip_code = n.zip_code
LEFT JOIN zip_supply sp ON sp.zip_code = n.zip_code
ORDER BY gap_rank, n.zip_code
LIMIT '50';

-- Q9 ZIP gaps - run 3
EXPLAIN (ANALYZE, BUFFERS)
WITH request_outstanding AS (
    SELECT r.request_id, r.recipient_org_id,
           r.requested_quantity
             - COALESCE(SUM(a.quantity_allocated) FILTER (WHERE a.status = 'delivered'), 0) AS outstanding
    FROM RecipientRequest r
    LEFT JOIN Allocation a ON a.request_id = r.request_id
    WHERE r.status IN ('open', 'partially_fulfilled', 'expired')
    GROUP BY r.request_id, r.recipient_org_id, r.requested_quantity
), zip_need AS (
    SELECT o.zip_code, SUM(ro.outstanding) AS unmet_servings,
           COUNT(*) FILTER (WHERE ro.outstanding > 0) AS unmet_requests
    FROM request_outstanding ro
    JOIN Organization o ON o.organization_id = ro.recipient_org_id
    WHERE o.zip_code IS NOT NULL
    GROUP BY o.zip_code
), zip_sites AS (
    SELECT zip_code, COUNT(*) AS active_recipient_sites
    FROM Organization
    WHERE status = 'active' AND organization_type IN ('recipient', 'both')
    GROUP BY zip_code
), zip_supply AS (
    SELECT o.zip_code, SUM(d.quantity) AS servings_donated_locally
    FROM FoodDonation d
    JOIN Organization o ON o.organization_id = d.donor_org_id
    GROUP BY o.zip_code
)
SELECT RANK() OVER (ORDER BY n.unmet_servings::numeric
                    / GREATEST(COALESCE(s.active_recipient_sites, 0), 1) DESC) AS gap_rank,
       n.zip_code, n.unmet_servings, n.unmet_requests,
       COALESCE(s.active_recipient_sites, 0)          AS active_recipient_sites,
       COALESCE(sp.servings_donated_locally, 0)        AS servings_donated_locally,
       ROUND(n.unmet_servings::numeric / GREATEST(COALESCE(s.active_recipient_sites, 0), 1), 0)
                                                       AS unmet_per_site
FROM zip_need n
LEFT JOIN zip_sites s  ON s.zip_code = n.zip_code
LEFT JOIN zip_supply sp ON sp.zip_code = n.zip_code
ORDER BY gap_rank, n.zip_code
LIMIT '50';

-- Q11 Fully served recipients - run 1
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.organization_id, o.organization_name, o.zip_code,
       COUNT(DISTINCT r.category_id) AS categories_requested,
       COUNT(DISTINCT r.request_id)  AS requests,
       (SELECT SUM(a.quantity_allocated)
        FROM Allocation a
        JOIN RecipientRequest r3 ON r3.request_id = a.request_id
        WHERE r3.recipient_org_id = o.organization_id
          AND a.status = 'delivered'
          AND r3.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)) AS servings_received
FROM Organization o
JOIN RecipientRequest r
  ON r.recipient_org_id = o.organization_id
 AND r.status <> 'cancelled'
 AND r.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
WHERE o.status = 'active'
  AND o.organization_type IN ('recipient', 'both')
  AND NOT EXISTS (                       -- there is no requested category ...
        SELECT 1
        FROM RecipientRequest r1
        WHERE r1.recipient_org_id = o.organization_id
          AND r1.status <> 'cancelled'
          AND r1.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
          AND NOT EXISTS (               -- ... that never received a delivery
                SELECT 1
                FROM Allocation a
                JOIN RecipientRequest r2 ON r2.request_id = a.request_id
                WHERE r2.recipient_org_id = o.organization_id
                  AND r2.category_id = r1.category_id
                  AND r2.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
                  AND a.status = 'delivered'))
GROUP BY o.organization_id, o.organization_name, o.zip_code
ORDER BY categories_requested DESC, servings_received DESC NULLS LAST, o.organization_id;

-- Q11 Fully served recipients - run 2
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.organization_id, o.organization_name, o.zip_code,
       COUNT(DISTINCT r.category_id) AS categories_requested,
       COUNT(DISTINCT r.request_id)  AS requests,
       (SELECT SUM(a.quantity_allocated)
        FROM Allocation a
        JOIN RecipientRequest r3 ON r3.request_id = a.request_id
        WHERE r3.recipient_org_id = o.organization_id
          AND a.status = 'delivered'
          AND r3.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)) AS servings_received
FROM Organization o
JOIN RecipientRequest r
  ON r.recipient_org_id = o.organization_id
 AND r.status <> 'cancelled'
 AND r.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
WHERE o.status = 'active'
  AND o.organization_type IN ('recipient', 'both')
  AND NOT EXISTS (                       -- there is no requested category ...
        SELECT 1
        FROM RecipientRequest r1
        WHERE r1.recipient_org_id = o.organization_id
          AND r1.status <> 'cancelled'
          AND r1.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
          AND NOT EXISTS (               -- ... that never received a delivery
                SELECT 1
                FROM Allocation a
                JOIN RecipientRequest r2 ON r2.request_id = a.request_id
                WHERE r2.recipient_org_id = o.organization_id
                  AND r2.category_id = r1.category_id
                  AND r2.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
                  AND a.status = 'delivered'))
GROUP BY o.organization_id, o.organization_name, o.zip_code
ORDER BY categories_requested DESC, servings_received DESC NULLS LAST, o.organization_id;

-- Q11 Fully served recipients - run 3
EXPLAIN (ANALYZE, BUFFERS)
SELECT o.organization_id, o.organization_name, o.zip_code,
       COUNT(DISTINCT r.category_id) AS categories_requested,
       COUNT(DISTINCT r.request_id)  AS requests,
       (SELECT SUM(a.quantity_allocated)
        FROM Allocation a
        JOIN RecipientRequest r3 ON r3.request_id = a.request_id
        WHERE r3.recipient_org_id = o.organization_id
          AND a.status = 'delivered'
          AND r3.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)) AS servings_received
FROM Organization o
JOIN RecipientRequest r
  ON r.recipient_org_id = o.organization_id
 AND r.status <> 'cancelled'
 AND r.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
WHERE o.status = 'active'
  AND o.organization_type IN ('recipient', 'both')
  AND NOT EXISTS (                       -- there is no requested category ...
        SELECT 1
        FROM RecipientRequest r1
        WHERE r1.recipient_org_id = o.organization_id
          AND r1.status <> 'cancelled'
          AND r1.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
          AND NOT EXISTS (               -- ... that never received a delivery
                SELECT 1
                FROM Allocation a
                JOIN RecipientRequest r2 ON r2.request_id = a.request_id
                WHERE r2.recipient_org_id = o.organization_id
                  AND r2.category_id = r1.category_id
                  AND r2.requested_at >= '2026-11-10 12:00:00'::timestamp - make_interval(days => '180'::int)
                  AND a.status = 'delivered'))
GROUP BY o.organization_id, o.organization_name, o.zip_code
ORDER BY categories_requested DESC, servings_received DESC NULLS LAST, o.organization_id;

