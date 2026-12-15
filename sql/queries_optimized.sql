-- =============================================================================
-- FoodBridge - optimized query versions
-- Q7-Q11 keep their original form (sql/queries.sql); they are sped up by the
-- indexes in sql/indexes.sql and by the API response cache. Q12 is rewritten:
--   * donation_remaining is computed once (MATERIALIZED) instead of being
--     inlined into a correlated subquery and re-aggregated per request;
--   * donations whose pickup window cannot overlap the analysis window are
--     filtered out early (implied by the join condition: same results);
--   * the correlated subquery becomes a LEFT JOIN + GROUP BY.
-- $1 = now (2026-11-10 12:00:00), $2 = days (14)
-- =============================================================================

-- Q12 (optimized). Structurally unmet demand
WITH request_outstanding AS (
    SELECT r.request_id, r.recipient_org_id, r.category_id, r.requested_at, r.needed_by,
           r.requested_quantity - COALESCE(SUM(a.quantity_allocated)
                                           FILTER (WHERE a.status <> 'cancelled'), 0) AS outstanding
    FROM RecipientRequest r
    LEFT JOIN Allocation a ON a.request_id = r.request_id
    WHERE r.status IN ('open', 'partially_fulfilled', 'expired')
      AND r.requested_at >= $1::timestamp - make_interval(days => $2::int)
    GROUP BY r.request_id, r.recipient_org_id, r.category_id, r.requested_at, r.needed_by,
             r.requested_quantity
), donation_remaining AS MATERIALIZED (
    SELECT d.donation_id, d.category_id, d.donated_at, d.pickup_deadline,
           d.quantity - COALESCE((SELECT SUM(a.quantity_allocated)
                                  FROM Allocation a
                                  WHERE a.donation_id = d.donation_id
                                    AND a.status <> 'cancelled'), 0) AS remaining
    FROM FoodDonation d
    WHERE d.status <> 'cancelled'
      AND d.pickup_deadline >= $1::timestamp - make_interval(days => $2::int)
), request_supply AS (
    SELECT q.request_id, q.recipient_org_id, q.category_id, q.outstanding,
           COALESCE(SUM(dr.remaining), 0) AS compatible_supply
    FROM request_outstanding q
    LEFT JOIN donation_remaining dr
           ON dr.category_id = q.category_id
          AND dr.donated_at <= q.needed_by
          AND dr.pickup_deadline >= q.requested_at
    WHERE q.outstanding > 0
    GROUP BY q.request_id, q.recipient_org_id, q.category_id, q.outstanding
)
SELECT c.category_id, c.category_name,
       COUNT(*)                                    AS unmeetable_requests,
       COUNT(DISTINCT rs.recipient_org_id)          AS recipients_affected,
       SUM(rs.outstanding - rs.compatible_supply)   AS total_shortfall_servings
FROM request_supply rs
JOIN FoodCategory c ON c.category_id = rs.category_id
WHERE rs.outstanding > rs.compatible_supply
GROUP BY c.category_id, c.category_name
HAVING SUM(rs.outstanding - rs.compatible_supply) > 0
ORDER BY total_shortfall_servings DESC;
