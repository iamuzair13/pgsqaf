import { query } from "@/lib/db"
import type { ReviewerAssignmentRow } from "@/types/workflow"
import type { ReviewStage } from "@/types/workflow"

/**
 * Reviewer authority is derived from users rows — no separate table.
 *
 *   users.role          → ReviewStage
 *   HOD                 → HOD          (scoped to users.department_id)
 *   FACULTY_DEAN        → DEAN         (scoped to users.faculty_id)
 *   SUPER_ADMIN         → HEAD_PGSR    (university-wide — the Head PGSR desk)
 *   FACULTY             → not a reviewer
 */
const PROJECTION = `u.id, u.email, u.name AS full_name,
    CASE u.role
      WHEN 'HOD' THEN 'HOD'
      WHEN 'FACULTY_DEAN' THEN 'DEAN'
      WHEN 'SUPER_ADMIN' THEN 'HEAD_PGSR'
    END AS role,
    u.faculty_id, u.department_id, u.status AS active, u.created_at`

type RawRow = Omit<ReviewerAssignmentRow, "role"> & { role: string }
// Normalize numeric ids — pg returns BIGINT as string, INTEGER as number;
// downstream === comparisons and Map.get lookups depend on real numbers.
const typed = (rows: RawRow[]) =>
  rows.map((r) => ({
    ...r,
    id: Number(r.id),
    role: r.role as ReviewStage,
    faculty_id: r.faculty_id == null ? null : Number(r.faculty_id),
    department_id: r.department_id == null ? null : Number(r.department_id),
  }))

/** Active reviewer roles held by one email — loaded on every withReviewer request. */
export async function listActiveByEmail(email: string) {
  const rows = await query<RawRow>(
    `SELECT ${PROJECTION}
     FROM users u
     WHERE u.email = $1 AND u.status AND u.role != 'FACULTY'
     ORDER BY u.created_at ASC`,
    [email]
  )
  return typed(rows)
}

/**
 * Every active reviewer relevant to a submission's routing: HODs of its
 * department, Deans of its faculty, and the Head PGSR (the applicant's own
 * role included — the workflow rules need it for skip checks).
 */
export async function listRelevant(facultyId: number | null, departmentId: number | null) {
  const rows = await query<RawRow>(
    `SELECT ${PROJECTION}
     FROM users u
     WHERE u.status AND (
       (u.role = 'HOD' AND u.department_id = $1) OR
       (u.role = 'FACULTY_DEAN' AND u.faculty_id = $2) OR
       u.role = 'SUPER_ADMIN'
     )`,
    [departmentId ?? -1, facultyId ?? -1]
  )
  return typed(rows)
}
