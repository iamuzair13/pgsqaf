-- 0008_review_workflow.sql — approval workflow (CONTEXT.md §13)
--
-- Routing + workflow columns on submissions, the reviewer_assignments
-- authority table, and the append-only submission_reviews history table.
-- Column/constraint names and types follow migration 0003 conventions
-- (BIGSERIAL ids, TIMESTAMP, VARCHAR/TEXT).

-- ---------------------------------------------------------------------
-- routing + workflow columns on submissions
-- ---------------------------------------------------------------------
ALTER TABLE submissions
    ADD COLUMN IF NOT EXISTS faculty_id    BIGINT REFERENCES faculties(id)    ON UPDATE CASCADE ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS department_id BIGINT REFERENCES departments(id) ON UPDATE CASCADE ON DELETE SET NULL,
    ADD COLUMN IF NOT EXISTS current_stage review_stage,
    ADD COLUMN IF NOT EXISTS review_round  INTEGER NOT NULL DEFAULT 0,
    ADD COLUMN IF NOT EXISTS returned_at   TIMESTAMP,
    ADD COLUMN IF NOT EXISTS approved_at   TIMESTAMP;
-- submitted_at already exists (0003)

-- current_stage is set iff the submission is IN_REVIEW
DO $$ BEGIN
    ALTER TABLE submissions
        ADD CONSTRAINT submissions_stage_matches_status
        CHECK ((status = 'IN_REVIEW') = (current_stage IS NOT NULL));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- ---------------------------------------------------------------------
-- reviewer authority — admin-managed (SUPER_ADMIN), never derived from SAP
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS reviewer_assignments (
    id            BIGSERIAL    PRIMARY KEY,
    email         VARCHAR(255) NOT NULL,                 -- lowercased (enforced by CHECK)
    full_name     VARCHAR(255),                          -- display only
    role          review_stage NOT NULL,                 -- HOD | DEAN | DEAN_PGSR
    faculty_id    BIGINT REFERENCES faculties(id)    ON UPDATE CASCADE ON DELETE CASCADE,
    department_id BIGINT REFERENCES departments(id) ON UPDATE CASCADE ON DELETE CASCADE,
    active        BOOLEAN      NOT NULL DEFAULT TRUE,
    created_by    BIGINT REFERENCES users(id)        ON UPDATE CASCADE ON DELETE SET NULL,
    created_at    TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT chk_reviewer_email_lower CHECK (email = lower(email)),
    CONSTRAINT chk_reviewer_scope CHECK (
        (role = 'HOD'       AND department_id IS NOT NULL AND faculty_id IS NULL) OR
        (role = 'DEAN'      AND faculty_id IS NOT NULL AND department_id IS NULL) OR
        (role = 'DEAN_PGSR' AND faculty_id IS NULL AND department_id IS NULL)
    )
);

-- One assignment per (email, role, scope). COALESCE collapses the nullable
-- scope columns so DEAN_PGSR's all-NULL scope is still unique per email.
CREATE UNIQUE INDEX IF NOT EXISTS reviewer_assignments_unique
    ON reviewer_assignments (email, role, COALESCE(department_id, faculty_id, 0));
CREATE INDEX IF NOT EXISTS reviewer_assignments_email_active
    ON reviewer_assignments (email) WHERE active;

-- ---------------------------------------------------------------------
-- submission_reviews — append-only decision history (insert + select only)
-- ---------------------------------------------------------------------
CREATE TABLE IF NOT EXISTS submission_reviews (
    id             BIGSERIAL       PRIMARY KEY,
    submission_id  BIGINT          NOT NULL,
    review_round   INTEGER         NOT NULL,
    stage          review_stage    NOT NULL,
    decision       review_decision NOT NULL,
    reviewer_email VARCHAR(255)    NOT NULL,             -- lowercased
    reviewer_name  VARCHAR(255),                         -- snapshot at decision time
    comment        TEXT,
    reason         TEXT,                                 -- e.g. 'APPLICANT_HOLDS_ROLE'
    decided_at     TIMESTAMP       NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_reviews_submission
        FOREIGN KEY (submission_id) REFERENCES submissions (id)
        ON UPDATE CASCADE
        ON DELETE CASCADE,
    CONSTRAINT chk_review_return_comment
        CHECK (decision <> 'RETURNED' OR length(btrim(comment)) >= 10)
);
CREATE INDEX IF NOT EXISTS submission_reviews_submission
    ON submission_reviews (submission_id, review_round, decided_at);
CREATE INDEX IF NOT EXISTS submission_reviews_reviewer
    ON submission_reviews (reviewer_email);

-- ---------------------------------------------------------------------
-- inbox / pipeline queries
-- ---------------------------------------------------------------------
CREATE INDEX IF NOT EXISTS submissions_pipeline ON submissions (status, current_stage, department_id);
CREATE INDEX IF NOT EXISTS submissions_faculty  ON submissions (faculty_id);

-- ---------------------------------------------------------------------
-- Backfill
-- ---------------------------------------------------------------------

-- 1a. Best-effort faculty_id from the text snapshot (case-insensitive, trimmed)
UPDATE submissions s
SET faculty_id = f.id
FROM faculties f
WHERE s.faculty_id IS NULL
  AND lower(btrim(s.faculty)) = lower(btrim(f.name));

-- 1b. Best-effort department_id. When faculty resolved, restrict the match
-- to that faculty; otherwise accept only a globally unique name match.
UPDATE submissions s
SET department_id = d.id
FROM departments d
WHERE s.department_id IS NULL
  AND lower(btrim(s.department)) = lower(btrim(d.name))
  AND (
        (s.faculty_id IS NOT NULL AND d.faculty_id = s.faculty_id)
        OR
        (s.faculty_id IS NULL AND (
            SELECT COUNT(*) FROM departments d2
            WHERE lower(btrim(d2.name)) = lower(btrim(s.department))
        ) = 1)
      );

-- 2. Existing SUBMITTED rows enter the new chain at the first stage.
--    The SUBMITTED enum value stays in the type but is never written again.
UPDATE submissions
SET status = 'IN_REVIEW',
    current_stage = 'HOD',
    review_round = 1,
    submitted_at = COALESCE(submitted_at, updated_at)
WHERE status = 'SUBMITTED';
