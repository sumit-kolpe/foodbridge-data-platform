-- =============================================================================
-- FoodBridge - indexes for query optimization
-- Run once as the master user after loading the data:
--   psql -h <host> -U <user> -d foodbridge -f sql/indexes.sql
-- PostgreSQL does not index foreign keys automatically; the analytics queries
-- join and correlate on them constantly, so these are the main wins.
-- =============================================================================

-- Allocation lookups by donation / by request (Q2, Q4, Q8, Q9, Q10, Q12, allocation routes).
-- INCLUDE makes them covering for the SUM(quantity_allocated) FILTER (status ...) pattern,
-- so the correlated sub-queries in Q10 are answered from the index alone.
CREATE INDEX IF NOT EXISTS ix_alloc_donation ON Allocation (donation_id) INCLUDE (quantity_allocated, status);
CREATE INDEX IF NOT EXISTS ix_alloc_request  ON Allocation (request_id)  INCLUDE (quantity_allocated, status);

-- Requests by category and time window (Q6, Q10's EXISTS, Q12)
CREATE INDEX IF NOT EXISTS ix_req_category_time ON RecipientRequest (category_id, requested_at);

-- Requests per recipient in a time window (Q11's NOT EXISTS / NOT EXISTS)
CREATE INDEX IF NOT EXISTS ix_req_recipient_time ON RecipientRequest (recipient_org_id, requested_at)
    INCLUDE (category_id, status);

-- Donations by status and posting time (Q2 feed, Q10's expired-in-window scan)
CREATE INDEX IF NOT EXISTS ix_don_status_time ON FoodDonation (status, donated_at);

-- Donations per donor (Q3 profile, Q8 leaderboard)
CREATE INDEX IF NOT EXISTS ix_don_donor ON FoodDonation (donor_org_id);

-- Donations by category and pickup window (Q12's compatible-supply range join)
CREATE INDEX IF NOT EXISTS ix_don_category_window ON FoodDonation (category_id, pickup_deadline, donated_at);

ANALYZE;

SELECT tablename, indexname FROM pg_indexes
WHERE schemaname = 'public' AND indexname LIKE 'ix\_%'
ORDER BY tablename, indexname;
