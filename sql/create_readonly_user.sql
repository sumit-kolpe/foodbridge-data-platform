-- FoodBridge - least-privilege read-only role
-- Run once as the database owner, connected to the foodbridge database.
-- Replace the password with a strong one (16+ chars, mixed) before running.

CREATE ROLE fb_readonly WITH LOGIN PASSWORD 'REPLACE_WITH_STRONG_PASSWORD';

GRANT CONNECT ON DATABASE foodbridge TO fb_readonly;
GRANT USAGE ON SCHEMA public TO fb_readonly;
GRANT SELECT ON ALL TABLES IN SCHEMA public TO fb_readonly;
-- tables created later (e.g. views, cache tables) are readable too
ALTER DEFAULT PRIVILEGES IN SCHEMA public GRANT SELECT ON TABLES TO fb_readonly;

-- protect the instance from runaway queries
ALTER ROLE fb_readonly SET statement_timeout = '600s';   -- unoptimized Q10/Q12 can take minutes
ALTER ROLE fb_readonly CONNECTION LIMIT 5;

-- check: should list SELECT on all five tables
SELECT table_name, privilege_type
FROM information_schema.role_table_grants
WHERE grantee = 'fb_readonly'
ORDER BY table_name;
