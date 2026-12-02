-- Rename the final review stage DEAN_PGSR -> HEAD_PGSR (Head of the PGSR
-- office). Postgres can't rename enum values, so swap the type and migrate
-- stored rows to the new label.
ALTER TYPE review_stage RENAME TO review_stage_old;
CREATE TYPE review_stage AS ENUM ('HOD', 'DEAN', 'HEAD_PGSR');

ALTER TABLE submissions
  ALTER COLUMN current_stage TYPE review_stage
  USING (CASE current_stage::text
           WHEN 'DEAN_PGSR' THEN 'HEAD_PGSR'
           ELSE current_stage::text
         END)::review_stage;

ALTER TABLE submission_reviews
  ALTER COLUMN stage TYPE review_stage
  USING (CASE stage::text
           WHEN 'DEAN_PGSR' THEN 'HEAD_PGSR'
           ELSE stage::text
         END)::review_stage;

DROP TYPE review_stage_old;
