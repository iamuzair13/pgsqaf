-- 0010_role_model.sql
--
-- Reviewer authority moves from the reviewer_assignments table onto
-- users.role + users scope columns. Roles are now:
--
--   SUPER_ADMIN   PG office — administers the system AND reviews at DEAN_PGSR
--   HOD           Head of Department — reviews at stage HOD (department scope)
--   FACULTY_DEAN  Faculty Dean       — reviews at stage DEAN (faculty scope)
--   FACULTY       Applicant — submits appraisals, reviews nothing
--
-- Every signed-in identity must therefore exist in `users`: Google/SAP
-- faculty are provisioned with role FACULTY on first sign-in and can be
-- promoted in /setup. password becomes nullable because provisioned SSO
-- rows never sign in with credentials.

ALTER TABLE users ALTER COLUMN password DROP NOT NULL;

-- Review scope for HOD (department) and FACULTY_DEAN (faculty).
ALTER TABLE users ADD COLUMN IF NOT EXISTS faculty_id    INT NULL REFERENCES faculties(id)   ON DELETE SET NULL;
ALTER TABLE users ADD COLUMN IF NOT EXISTS department_id INT NULL REFERENCES departments(id) ON DELETE SET NULL;

-- ADMIN accounts are removed — they had no place in the new model.
DELETE FROM users WHERE role = 'ADMIN';

-- Swap the enum: PG enum values can't be dropped, so rename + rebuild.
ALTER TYPE user_role RENAME TO user_role_old;
CREATE TYPE user_role AS ENUM ('SUPER_ADMIN', 'HOD', 'FACULTY_DEAN', 'FACULTY');
ALTER TABLE users ALTER COLUMN role DROP DEFAULT;
ALTER TABLE users ALTER COLUMN role TYPE user_role USING role::text::user_role;
ALTER TABLE users ALTER COLUMN role SET DEFAULT 'FACULTY';
DROP TYPE user_role_old;

-- Reviewer authority is now derived from users.role + scope columns.
DROP TABLE IF EXISTS reviewer_assignments;
