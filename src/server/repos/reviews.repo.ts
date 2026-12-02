import { query, type DbHandle } from "@/lib/db"
import type { ReviewStage, SubmissionReview } from "@/types/workflow"
import type { ReviewerAssignment } from "@/server/workflow/stages"

const REVIEW_COLS =
  "id, submission_id, review_round, stage, decision, reviewer_email, reviewer_name, comment, reason, decided_at"

/* ------------------------- append-only history ------------------------- */

export function insertReview(
  db: DbHandle,
  input: {
    submission_id: number
    review_round: number
    stage: ReviewStage
    decision: "APPROVED" | "RETURNED" | "SKIPPED"
    reviewer_email: string
    reviewer_name: string | null
    comment: string | null
    reason: string | null
  }
) {
  return db.query(
    `INSERT INTO submission_reviews
       (submission_id, review_round, stage, decision, reviewer_email, reviewer_name, comment, reason)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8)
     RETURNING ${REVIEW_COLS}`,
    [
      input.submission_id,
      input.review_round,
      input.stage,
      input.decision,
      input.reviewer_email,
      input.reviewer_name,
      input.comment,
      input.reason,
    ]
  )
}

/** History for one submission — newest round first, chronological within a round. */
export function listForSubmission(submissionId: number) {
  return query<SubmissionReview>(
    `SELECT ${REVIEW_COLS} FROM submission_reviews
     WHERE submission_id = $1
     ORDER BY review_round DESC, decided_at ASC, id ASC`,
    [submissionId]
  )
}

/** Has this person left a non-skip decision on this submission? */
export async function hasDecisionBy(submissionId: number, reviewerEmail: string) {
  const rows = await query<{ id: number }>(
    `SELECT id FROM submission_reviews
     WHERE submission_id = $1 AND reviewer_email = $2 AND decision <> 'SKIPPED'
     LIMIT 1`,
    [submissionId, reviewerEmail]
  )
  return rows.length > 0
}

/* ------------------------------ submission ---------------------------- */

export function getSubmissionForUpdateById(db: DbHandle, submissionId: number) {
  return db
    .query<{
      id: number
      erp_id: string
      framework_id: number
      status: string
      current_stage: ReviewStage | null
      review_round: number
      faculty_id: number | null
      department_id: number | null
    }>(
      `SELECT id, erp_id, framework_id, status, current_stage, review_round,
              faculty_id, department_id
       FROM submissions WHERE id = $1 FOR UPDATE`,
      [submissionId]
    )
    .then((r) => r.rows)
}

export function advanceStage(db: DbHandle, submissionId: number, stage: ReviewStage) {
  return db.query(
    `UPDATE submissions SET current_stage = $2 WHERE id = $1 AND status = 'IN_REVIEW'`,
    [submissionId, stage]
  )
}

export function markApproved(db: DbHandle, submissionId: number) {
  return db.query(
    `UPDATE submissions
     SET status = 'APPROVED', current_stage = NULL, approved_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [submissionId]
  )
}

export function markReturned(db: DbHandle, submissionId: number) {
  return db.query(
    `UPDATE submissions
     SET status = 'RETURNED', current_stage = NULL, returned_at = CURRENT_TIMESTAMP
     WHERE id = $1`,
    [submissionId]
  )
}

/* ------------------------------ reviewer reads ------------------------ */

/** The submission row + framework label — no ownership scoping (reviewers). */
export function getSubmissionRow(submissionId: number) {
  return query<Record<string, unknown>>(
    `SELECT s.*, f.title AS framework_title, f.version AS framework_version,
            f.description AS framework_description
     FROM submissions s
     JOIN frameworks f ON f.id = s.framework_id
     WHERE s.id = $1`,
    [submissionId]
  )
}

/** Attachment bytes for one answer — reviewer download, checked like detail(). */
export function getAnswerAttachment(submissionId: number, answerId: number) {
  return query<{
    id: number
    attachment_name: string | null
    attachment_type: string | null
    attachment_data: string | null
  }>(
    `SELECT id, attachment_name, attachment_type, attachment_data
     FROM submission_answers
     WHERE id = $1 AND submission_id = $2`,
    [answerId, submissionId]
  )
}

/* --------------------------------- inbox ------------------------------- */

export interface InboxRow {
  id: number
  erp_id: string
  applicant_name: string
  applicant_email: string
  department: string
  faculty: string
  program: string
  framework_id: number
  framework_title: string
  status: string
  current_stage: ReviewStage | null
  review_round: number
  submitted_at: string | null
  my_decision: string | null
  my_decided_at: string | null
}

interface InboxFilters {
  stage?: ReviewStage
  q?: string
  page: number
  pageSize: number
}

/**
 * Scope-matched WHERE fragments for the caller's assignments — one OR-able
 * clause per assignment, plus the never-self rule.
 */
function scopeClauses(assignments: ReviewerAssignment[]) {
  const clauses: string[] = []
  const params: unknown[] = []
  for (const a of assignments) {
    if (a.role === "HOD") {
      params.push(a.departmentId)
      clauses.push(`(s.current_stage = 'HOD' AND s.department_id = $${params.length})`)
    } else if (a.role === "DEAN") {
      params.push(a.facultyId)
      clauses.push(`(s.current_stage = 'DEAN' AND s.faculty_id = $${params.length})`)
    } else {
      clauses.push(`(s.current_stage = 'HEAD_PGSR')`)
    }
  }
  return { clauses, params }
}

/** Submissions waiting at a stage the caller can act on. */
export async function pendingInbox(
  email: string,
  assignments: ReviewerAssignment[],
  filters: InboxFilters
) {
  const { clauses, params } = scopeClauses(assignments)
  if (!clauses.length) return { data: [] as InboxRow[], total: 0 }

  params.push(email.toLowerCase())
  const emailParam = params.length
  const where = [
    `s.status = 'IN_REVIEW'`,
    `s.erp_id <> $${emailParam}`,
    `(${clauses.join(" OR ")})`,
  ]
  if (filters.stage) {
    params.push(filters.stage)
    where.push(`s.current_stage = $${params.length}`)
  }
  if (filters.q) {
    params.push(`%${filters.q}%`)
    where.push(
      `(s.applicant_name ILIKE $${params.length} OR s.applicant_email ILIKE $${params.length}
        OR s.erp_id ILIKE $${params.length} OR f.title ILIKE $${params.length})`
    )
  }

  const whereSql = where.join(" AND ")
  const base = `FROM submissions s JOIN frameworks f ON f.id = s.framework_id WHERE ${whereSql}`

  const [{ count }] = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count ${base}`,
    params
  )

  params.push(filters.pageSize, (filters.page - 1) * filters.pageSize)
  const data = await query<InboxRow>(
    `SELECT s.id, s.erp_id, s.applicant_name, s.applicant_email, s.department,
            s.faculty, s.program, s.framework_id, f.title AS framework_title,
            s.status, s.current_stage, s.review_round, s.submitted_at,
            NULL AS my_decision, NULL AS my_decided_at
     ${base}
     ORDER BY s.submitted_at ASC NULLS LAST, s.id ASC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  )
  return { data, total: parseInt(count, 10) }
}

/** Submissions the caller has previously decided on (any status). */
export async function decidedInbox(
  email: string,
  filters: InboxFilters
) {
  const params: unknown[] = [email.toLowerCase()]
  const where = [
    `EXISTS (
       SELECT 1 FROM submission_reviews r
       WHERE r.submission_id = s.id AND r.reviewer_email = $1 AND r.decision <> 'SKIPPED'
     )`,
  ]
  if (filters.stage) {
    params.push(filters.stage)
    where.push(`s.current_stage = $${params.length}`)
  }
  if (filters.q) {
    params.push(`%${filters.q}%`)
    where.push(
      `(s.applicant_name ILIKE $${params.length} OR s.applicant_email ILIKE $${params.length}
        OR s.erp_id ILIKE $${params.length} OR f.title ILIKE $${params.length})`
    )
  }

  const whereSql = where.join(" AND ")
  const base = `FROM submissions s JOIN frameworks f ON f.id = s.framework_id WHERE ${whereSql}`

  const [{ count }] = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count ${base}`,
    params
  )

  params.push(email.toLowerCase(), filters.pageSize, (filters.page - 1) * filters.pageSize)
  const data = await query<InboxRow>(
    `SELECT s.id, s.erp_id, s.applicant_name, s.applicant_email, s.department,
            s.faculty, s.program, s.framework_id, f.title AS framework_title,
            s.status, s.current_stage, s.review_round, s.submitted_at,
            (SELECT r2.decision FROM submission_reviews r2
              WHERE r2.submission_id = s.id AND r2.reviewer_email = $${params.length - 2}
                AND r2.decision <> 'SKIPPED'
              ORDER BY r2.decided_at DESC LIMIT 1) AS my_decision,
            (SELECT r2.decided_at FROM submission_reviews r2
              WHERE r2.submission_id = s.id AND r2.reviewer_email = $${params.length - 2}
                AND r2.decision <> 'SKIPPED'
              ORDER BY r2.decided_at DESC LIMIT 1) AS my_decided_at
     ${base}
     ORDER BY s.updated_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  )
  return { data, total: parseInt(count, 10) }
}

/** Pending counts per stage the caller can act on (sidebar badge). */
export async function pendingSummary(email: string, assignments: ReviewerAssignment[]) {
  const { clauses, params } = scopeClauses(assignments)
  if (!clauses.length) return {} as Partial<Record<ReviewStage, number>>
  params.push(email.toLowerCase())
  const rows = await query<{ stage: ReviewStage; count: string }>(
    `SELECT s.current_stage AS stage, COUNT(*)::text AS count
     FROM submissions s
     WHERE s.status = 'IN_REVIEW' AND s.erp_id <> $${params.length}
       AND (${clauses.join(" OR ")})
     GROUP BY s.current_stage`,
    params
  )
  const out: Partial<Record<ReviewStage, number>> = {}
  for (const r of rows) out[r.stage] = parseInt(r.count, 10)
  return out
}
