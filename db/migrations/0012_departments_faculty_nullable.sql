-- Departments are managed standalone — faculty is now an optional link,
-- not a required parent. Submissions store faculty_id denormalized at
-- creation, so a NULL here simply means no faculty-scoped (dean) routing.
ALTER TABLE departments ALTER COLUMN faculty_id DROP NOT NULL;
