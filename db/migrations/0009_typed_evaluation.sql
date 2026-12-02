-- 0009_typed_evaluation.sql — typed indicator responses + criterion-level eval
--
-- New evaluation model (CONTEXT.md §13/§15 rules finalized):
--   * indicators collect typed responses (YES_NO | NUMERIC | TEXT)
--   * the rubric grade is ONE manual selection per criterion (1–5 ladder)
--   * evidence is a criterion-level Yes/No toggle with an optional upload
--   * existing submissions stay on the legacy per-indicator rubric path
--     (eval_model = 'LEGACY'); new submissions default to 'TYPED'.
--
-- Additive only — no existing column or row is removed or rewritten.

-- 1. indicator response types ------------------------------------------------
DO $$ BEGIN
    CREATE TYPE indicator_response_type AS ENUM ('YES_NO', 'NUMERIC', 'TEXT');
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

ALTER TABLE indicators
    ADD COLUMN IF NOT EXISTS response_type indicator_response_type
    NOT NULL DEFAULT 'TEXT';

-- 2. typed answer columns on submission_answers ------------------------------
-- rubric_id/score/attachment_* stay for the LEGACY model only.
ALTER TABLE submission_answers
    ADD COLUMN IF NOT EXISTS answer_bool   BOOLEAN        NULL,
    ADD COLUMN IF NOT EXISTS answer_number DECIMAL(15, 4) NULL;

-- 3. model flag on submissions -----------------------------------------------
ALTER TABLE submissions
    ADD COLUMN IF NOT EXISTS eval_model VARCHAR(10) NOT NULL DEFAULT 'TYPED';

-- Every row that existed before this migration is legacy data.
UPDATE submissions SET eval_model = 'LEGACY' WHERE eval_model = 'TYPED';

DO $$ BEGIN
    ALTER TABLE submissions
        ADD CONSTRAINT chk_eval_model CHECK (eval_model IN ('LEGACY', 'TYPED'));
EXCEPTION WHEN duplicate_object THEN NULL; END $$;

-- 4. criterion-level evaluation ----------------------------------------------
-- One row per (submission, criterion): the manually selected rubric grade
-- plus the Yes/No evidence toggle and optional upload.
--
-- Data-loss safeguard: when evidence_flag flips YES→NO the file columns are
-- RETAINED in the row — a flip back to YES restores the same upload without
-- re-uploading. Readers only expose the file when evidence_flag = true.
CREATE TABLE IF NOT EXISTS submission_criteria_eval (
    id             BIGSERIAL    PRIMARY KEY,
    submission_id  BIGINT       NOT NULL,
    criteria_id    BIGINT       NOT NULL,
    rubric_id      BIGINT,
    score          INTEGER,                    -- snapshot of rubric.score at pick time
    evidence_flag  BOOLEAN,                    -- NULL = unanswered
    evidence_name  VARCHAR(255),
    evidence_type  VARCHAR(100),
    evidence_data  TEXT,
    updated_at     TIMESTAMP    NOT NULL DEFAULT CURRENT_TIMESTAMP,

    CONSTRAINT fk_eval_submission
        FOREIGN KEY (submission_id) REFERENCES submissions (id)
        ON UPDATE CASCADE ON DELETE CASCADE,
    CONSTRAINT fk_eval_criteria
        FOREIGN KEY (criteria_id) REFERENCES criteria (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT fk_eval_rubric
        FOREIGN KEY (rubric_id) REFERENCES rubrics (id)
        ON UPDATE CASCADE ON DELETE RESTRICT,
    CONSTRAINT uq_eval_submission_criteria UNIQUE (submission_id, criteria_id)
);
CREATE INDEX IF NOT EXISTS submission_criteria_eval_submission
    ON submission_criteria_eval (submission_id);
