import { query, type DbHandle } from "@/lib/db"
import type { AnswerInput } from "@/schemas/submission"
import type { ReviewStage, SubmissionStatus } from "@/types/workflow"

async function rows<T>(db: DbHandle, text: string, params?: unknown[]): Promise<T[]> {
  const r = await db.query(text, params)
  return r.rows as T[]
}

export function findPublishedFramework(frameworkId: number) {
  return query<{ id: number }>(
    "SELECT id FROM frameworks WHERE id = $1 AND status = 'PUBLISHED' LIMIT 1",
    [frameworkId]
  )
}

export function findDraftSubmission(erpId: string, frameworkId: number) {
  return query<{ id: number }>(
    `SELECT id FROM submissions
     WHERE erp_id = $1 AND framework_id = $2 AND status = 'DRAFT'
     ORDER BY updated_at DESC LIMIT 1`,
    [erpId, frameworkId]
  )
}

export function createSubmission(input: {
  erp_id: string
  applicant_name: string
  applicant_email: string
  registration_no: string
  faculty: string
  department: string
  program: string
  framework_id: number
  faculty_id: number | null
  department_id: number | null
}) {
  return query<{ id: number }>(
    `INSERT INTO submissions
       (erp_id, applicant_name, applicant_email, registration_no, faculty, department, program, framework_id, faculty_id, department_id)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     RETURNING id`,
    [
      input.erp_id,
      input.applicant_name,
      input.applicant_email,
      input.registration_no,
      input.faculty,
      input.department,
      input.program,
      input.framework_id,
      input.faculty_id,
      input.department_id,
    ]
  )
}

/* --------------------------- routing resolution ------------------------- */

/** All faculty ids whose name matches (case-insensitive, trimmed). */
export function findFacultyIdsByName(name: string) {
  return query<{ id: number }>(
    `SELECT id FROM faculties WHERE lower(btrim(name)) = lower(btrim($1))`,
    [name]
  )
}

/**
 * Department rows matching a name (with their owning faculty). When
 * facultyId is given the match is restricted to that faculty; otherwise
 * every department matches by name.
 */
export function findDepartmentRowsByName(name: string, facultyId: number | null) {
  return facultyId === null
    ? query<{ id: number; faculty_id: number | null }>(
        `SELECT id, faculty_id FROM departments WHERE lower(btrim(name)) = lower(btrim($1))`,
        [name]
      )
    : query<{ id: number; faculty_id: number | null }>(
        `SELECT id, faculty_id FROM departments
         WHERE lower(btrim(name)) = lower(btrim($1)) AND faculty_id = $2`,
        [name, facultyId]
      )
}

/**
 * Fallback for inconsistent SAP naming — "Dept of X" vs "Department of X" vs
 * "University Institute of X". Strips the institutional prefix on both sides
 * and compares the core name. Still unique-match-only; a wrong guess is
 * worse than an unresolved route.
 */
const DEPT_PREFIX_RE =
  "'^(the\\s+)?(university\\s+)?(dept\\.?|department|institute|college|school|faculty)(\\s+of)?\\s+'"

export function findDepartmentRowsByNormalizedName(name: string, facultyId: number | null) {
  const norm = `lower(btrim(regexp_replace(name, ${DEPT_PREFIX_RE}, '', 'gi')))`
  const arg = `lower(btrim(regexp_replace($1, ${DEPT_PREFIX_RE}, '', 'gi')))`
  // Names that strip to empty must never match — empty = empty would be a
  // false positive for every row.
  const guard = `${norm} <> ''`
  return facultyId === null
    ? query<{ id: number; faculty_id: number }>(
        `SELECT id, faculty_id FROM departments WHERE ${norm} = ${arg} AND ${guard}`,
        [name]
      )
    : query<{ id: number; faculty_id: number }>(
        `SELECT id, faculty_id FROM departments
         WHERE ${norm} = ${arg} AND faculty_id = $2 AND ${guard}`,
        [name, facultyId]
      )
}

/** Sets routing ids — used at start(), on save retries, and by admin PATCH. */
export function updateRoutingIds(
  db: DbHandle,
  submissionId: number,
  facultyId: number | null,
  departmentId: number | null
) {
  return db.query(
    `UPDATE submissions SET faculty_id = $2, department_id = $3 WHERE id = $1`,
    [submissionId, facultyId, departmentId]
  )
}

export function getSubmissionSummary(submissionId: number, erpId: string) {
  return query<Record<string, unknown>>(
    `SELECT s.*, f.title AS framework_title, f.version AS framework_version,
            f.description AS framework_description,
            COUNT(DISTINCT sa.indicator_id) FILTER (WHERE sa.score IS NOT NULL)::int AS answered_count,
            COUNT(DISTINCT i.id)::int AS indicator_count
     FROM submissions s
     JOIN frameworks f ON f.id = s.framework_id
     LEFT JOIN criteria c ON c.framework_id = f.id
     LEFT JOIN indicators i ON i.criteria_id = c.id
     LEFT JOIN submission_answers sa ON sa.submission_id = s.id AND sa.indicator_id = i.id
     WHERE s.id = $1 AND s.erp_id = $2
     GROUP BY s.id, f.id`,
    [submissionId, erpId]
  )
}

export function listCriteriaForFramework(frameworkId: number) {
  return query<Record<string, unknown>>(
    `SELECT id, framework_id, title, domain, measure, total_weight, display_order
     FROM criteria WHERE framework_id = $1 ORDER BY display_order, id`,
    [frameworkId]
  )
}

export function listIndicatorsWithAnswers(submissionId: number, criteriaIds: number[]) {
  return query<Record<string, unknown>>(
    `SELECT i.id, i.criteria_id, i.question, i.weight, i.require_attachment, i.response_type, i.display_order,
            sa.id AS answer_id,
            sa.rubric_id, sa.score, sa.response, sa.answer_bool, sa.answer_number,
            sa.attachment_name, sa.attachment_type, sa.attachment_data
     FROM indicators i
     LEFT JOIN submission_answers sa ON sa.indicator_id = i.id AND sa.submission_id = $1
     WHERE i.criteria_id = ANY($2::bigint[])
     ORDER BY i.display_order, i.id`,
    [submissionId, criteriaIds]
  )
}

export function listRubricsForCriteria(criteriaIds: number[]) {
  return query<Record<string, unknown>>(
    `SELECT r.id, r.criteria_id, r.score, r.descriptor_id,
            rd.name AS descriptor_name, r.performance_standard, r.display_order
     FROM rubrics r
     JOIN rubric_descriptors rd ON rd.id = r.descriptor_id
     WHERE r.criteria_id = ANY($1::bigint[])
     ORDER BY r.display_order, r.id`,
    [criteriaIds]
  )
}

export function getSubmissionForUpdate(db: DbHandle, submissionId: number, erpId: string) {
  return rows<{
    id: number
    framework_id: number
    status: SubmissionStatus
    current_stage: ReviewStage | null
    review_round: number
    faculty_id: number | null
    department_id: number | null
    faculty: string
    department: string
    eval_model: string
  }>(
    db,
    `SELECT id, framework_id, status, current_stage, review_round,
            faculty_id, department_id, faculty, department, eval_model
     FROM submissions
     WHERE id = $1 AND erp_id = $2 FOR UPDATE`,
    [submissionId, erpId]
  )
}

export function listIndicatorsForFramework(
  db: DbHandle,
  frameworkId: number
) {
  return rows<{ id: number; criteria_id: number; require_attachment: boolean; response_type: string; total_weight: number }>(
    db,
    `SELECT i.id, i.criteria_id, i.require_attachment, i.response_type, c.total_weight
     FROM indicators i
     JOIN criteria c ON c.id = i.criteria_id
     WHERE c.framework_id = $1`,
    [frameworkId]
  )
}

export function listCriteriaForFrameworkScoped(db: DbHandle, frameworkId: number) {
  return rows<{ id: number }>(
    db,
    `SELECT id FROM criteria WHERE framework_id = $1`,
    [frameworkId]
  )
}

export function listRubricsForFramework(
  db: DbHandle,
  frameworkId: number
) {
  return rows<{ id: number; criteria_id: number; score: number }>(
    db,
    `SELECT r.id, r.criteria_id, r.score
     FROM rubrics r
     JOIN criteria c ON c.id = r.criteria_id
     WHERE c.framework_id = $1`,
    [frameworkId]
  )
}

export function upsertAnswer(db: DbHandle, submissionId: number, answer: AnswerInput) {
  return db.query(
    `INSERT INTO submission_answers
       (submission_id, indicator_id, rubric_id, score, response, answer_bool, answer_number,
        attachment_name, attachment_type, attachment_data)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (submission_id, indicator_id) DO UPDATE SET
       rubric_id = EXCLUDED.rubric_id,
       score = EXCLUDED.score,
       response = EXCLUDED.response,
       answer_bool = EXCLUDED.answer_bool,
       answer_number = EXCLUDED.answer_number,
       attachment_name = EXCLUDED.attachment_name,
       attachment_type = EXCLUDED.attachment_type,
       attachment_data = EXCLUDED.attachment_data`,
    [
      submissionId,
      answer.indicator_id,
      answer.rubric_id ?? null,
      answer.score ?? null,
      answer.response,
      answer.answer_bool ?? null,
      answer.answer_number ?? null,
      answer.attachment_name ?? null,
      answer.attachment_type ?? null,
      answer.attachment_data ?? null,
    ]
  )
}

export function listAnswers(db: DbHandle, submissionId: number) {
  return rows<{
    indicator_id: number
    rubric_id: number | null
    score: number | null
    response: string | null
    answer_bool: boolean | null
    answer_number: number | null
    attachment_name: string | null
  }>(
    db,
    `SELECT indicator_id, rubric_id, score, response, answer_bool, answer_number, attachment_name
     FROM submission_answers WHERE submission_id = $1`,
    [submissionId]
  )
}

/* -------------------- criterion-level eval (TYPED model) ----------------- */

export function upsertCriteriaEval(
  db: DbHandle,
  submissionId: number,
  input: {
    criteria_id: number
    rubric_id: number | null
    score: number | null
    evidence_flag: boolean | null
    evidence_name: string | null
    evidence_type: string | null
    evidence_data: string | null
  }
) {
  return db.query(
    `INSERT INTO submission_criteria_eval
       (submission_id, criteria_id, rubric_id, score, evidence_flag,
        evidence_name, evidence_type, evidence_data, updated_at)
     VALUES ($1, $2, $3, $4, $5, $6, $7, $8, CURRENT_TIMESTAMP)
     ON CONFLICT (submission_id, criteria_id) DO UPDATE SET
       rubric_id = EXCLUDED.rubric_id,
       score = EXCLUDED.score,
       evidence_flag = EXCLUDED.evidence_flag,
       evidence_name = EXCLUDED.evidence_name,
       evidence_type = EXCLUDED.evidence_type,
       evidence_data = EXCLUDED.evidence_data,
       updated_at = CURRENT_TIMESTAMP`,
    [
      submissionId,
      input.criteria_id,
      input.rubric_id,
      input.score,
      input.evidence_flag,
      input.evidence_name,
      input.evidence_type,
      input.evidence_data,
    ]
  )
}

export function listCriteriaEvals(db: DbHandle, submissionId: number) {
  return rows<{
    criteria_id: number
    rubric_id: number | null
    score: number | null
    evidence_flag: boolean | null
    evidence_name: string | null
    evidence_type: string | null
    evidence_data: string | null
  }>(
    db,
    `SELECT criteria_id, rubric_id, score, evidence_flag,
            evidence_name, evidence_type, evidence_data
     FROM submission_criteria_eval WHERE submission_id = $1`,
    [submissionId]
  )
}

/**
 * Autosave / failed-submit bookkeeping: refreshes progress while keeping the
 * editable status (DRAFT or RETURNED) untouched.
 */
export function updateDraftProgress(
  db: DbHandle,
  submissionId: number,
  progress: number
) {
  return db.query(
    `UPDATE submissions SET progress = $2 WHERE id = $1`,
    [submissionId, progress]
  )
}

/**
 * Submit: enter the approval chain at `firstStage`, bump the round, freeze
 * the score, clear the return marker.
 */
export function markInReview(
  db: DbHandle,
  submissionId: number,
  firstStage: ReviewStage,
  progress: number,
  totalScore: number | null
) {
  return db.query(
    `UPDATE submissions
     SET status = 'IN_REVIEW', current_stage = $2,
         review_round = review_round + 1,
         submitted_at = CURRENT_TIMESTAMP, returned_at = NULL, approved_at = NULL,
         progress = $3, total_score = $4
     WHERE id = $1`,
    [submissionId, firstStage, progress, totalScore]
  )
}

export async function deleteDraftSubmission(submissionId: number, erpId: string) {
  const r = await query<{ id: number }>(
    "DELETE FROM submissions WHERE id = $1 AND erp_id = $2 AND status = 'DRAFT' RETURNING id",
    [submissionId, erpId]
  )
  return r.length > 0
}

/* --------------------------- admin pipeline ----------------------------- */

export interface PipelineFilters {
  status?: SubmissionStatus
  stage?: ReviewStage
  faculty_id?: number
  department_id?: number
  q?: string
  page: number
  pageSize: number
}

export interface PipelineRow {
  id: number
  erp_id: string
  applicant_name: string
  applicant_email: string
  faculty: string
  department: string
  program: string
  faculty_id: number | null
  department_id: number | null
  framework_id: number
  framework_title: string
  status: SubmissionStatus
  waiting_on: ReviewStage | null
  review_round: number
  progress: number
  total_score: number | null
  submitted_at: string | null
  updated_at: string
  no_reviewer_assigned: boolean
}

export async function listPipeline(filters: PipelineFilters) {
  const params: unknown[] = []
  const where: string[] = []
  if (filters.status) {
    params.push(filters.status)
    where.push(`s.status = $${params.length}`)
  }
  if (filters.stage) {
    params.push(filters.stage)
    where.push(`s.current_stage = $${params.length}`)
  }
  if (filters.faculty_id) {
    params.push(filters.faculty_id)
    where.push(`s.faculty_id = $${params.length}`)
  }
  if (filters.department_id) {
    params.push(filters.department_id)
    where.push(`s.department_id = $${params.length}`)
  }
  if (filters.q) {
    params.push(`%${filters.q}%`)
    where.push(
      `(s.applicant_name ILIKE $${params.length} OR s.applicant_email ILIKE $${params.length}
        OR s.department ILIKE $${params.length} OR s.faculty ILIKE $${params.length}
        OR f.title ILIKE $${params.length})`
    )
  }

  const whereSql = where.length ? `WHERE ${where.join(" AND ")}` : ""
  const base = `FROM submissions s JOIN frameworks f ON f.id = s.framework_id ${whereSql}`

  const [{ count }] = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count ${base}`,
    params
  )

  params.push(filters.pageSize, (filters.page - 1) * filters.pageSize)
  const data = await query<PipelineRow>(
    `SELECT s.id, s.erp_id, s.applicant_name, s.applicant_email,
            s.faculty, s.department, s.program, s.faculty_id, s.department_id,
            s.framework_id, f.title AS framework_title, s.status,
            s.current_stage AS waiting_on, s.review_round, s.progress,
            s.total_score, s.submitted_at, s.updated_at,
            (s.status = 'IN_REVIEW' AND NOT EXISTS (
              SELECT 1 FROM users u
              WHERE u.status AND u.email <> s.erp_id AND (
                (s.current_stage = 'HOD' AND u.role = 'HOD' AND u.department_id = s.department_id) OR
                (s.current_stage = 'DEAN' AND u.role = 'FACULTY_DEAN' AND u.faculty_id = s.faculty_id) OR
                (s.current_stage = 'HEAD_PGSR' AND u.role = 'SUPER_ADMIN')
              )
            )) AS no_reviewer_assigned
     ${base}
     ORDER BY s.updated_at DESC
     LIMIT $${params.length - 1} OFFSET $${params.length}`,
    params
  )
  return { data, total: parseInt(count, 10) }
}

/** Status + routing for the SUPER_ADMIN routing fix endpoint. */
export function getSubmissionStatus(submissionId: number) {
  return query<{
    id: number
    status: SubmissionStatus
    faculty_id: number | null
    department_id: number | null
  }>(
    `SELECT id, status, faculty_id, department_id FROM submissions WHERE id = $1`,
    [submissionId]
  )
}
