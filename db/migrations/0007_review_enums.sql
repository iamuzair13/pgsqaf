-- no-transaction
-- 0007_review_enums.sql — approval workflow enum types (CONTEXT.md §13)
--
-- ALTER TYPE … ADD VALUE cannot run inside a transaction block on
-- Postgres < 12, and a value added in a transaction cannot be used until
-- that transaction commits — so this file intentionally runs without one
-- (see scripts/migrate.ts). Every statement is idempotent.

ALTER TYPE submission_status ADD VALUE IF NOT EXISTS 'RETURNED';
ALTER TYPE submission_status ADD VALUE IF NOT EXISTS 'IN_REVIEW';
ALTER TYPE submission_status ADD VALUE IF NOT EXISTS 'APPROVED';

DO $$ BEGIN
    CREATE TYPE review_stage AS ENUM ('HOD', 'DEAN', 'DEAN_PGSR');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

DO $$ BEGIN
    CREATE TYPE review_decision AS ENUM ('APPROVED', 'RETURNED', 'SKIPPED');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;
