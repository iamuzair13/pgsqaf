import { query } from "@/lib/db"
import type { ReviewStage, SubmissionStatus } from "@/types/workflow"

/**
 * Read-only aggregate queries that feed the PG-office docket ("/").
 * The route is already SUPER_ADMIN-gated in ROUTE_ACCESS, so these run
 * server-side without a second permission check — they never filter per
 * user because only the Head PGSR can reach the page.
 */

export interface DocketMonth {
  /** "Nov 2026" — tooltip/row label. */
  label: string
  /** "Nov" — axis tick. */
  tick: string
  /** Dossiers filed that month (submitted_at). */
  filed: number
  /** Review decisions recorded that month (submission_reviews.decided_at). */
  decided: number
}

export interface DocketDesk {
  stage: ReviewStage
  waiting: number
}

export interface DocketRow {
  id: number
  applicant_name: string
  faculty: string
  department: string
  faculty_id: number | null
  department_id: number | null
  framework_title: string
  status: SubmissionStatus
  waiting_on: ReviewStage | null
  /** Stages already cleared (APPROVED/SKIPPED) in the current review round. */
  stages_done: ReviewStage[]
  review_round: number
  submitted_at: string | null
  updated_at: string
  no_reviewer_assigned: boolean
}

export interface DocketData {
  counts: {
    total: number
    draft: number
    inReview: number
    returned: number
    approved: number
  }
  desks: DocketDesk[]
  unassigned: number
  /** Last 12 calendar months, oldest first. */
  series: DocketMonth[]
  /** Dossiers filed per faculty (top 6 + "Other" folded in client if needed). */
  byFaculty: { label: string; value: number }[]
  rows: DocketRow[]
}

async function getCounts() {
  const [row] = await query<{
    total: string
    draft: string
    in_review: string
    returned: string
    approved: string
  }>(
    `SELECT COUNT(*)::text AS total,
            COUNT(*) FILTER (WHERE status = 'DRAFT')::text AS draft,
            COUNT(*) FILTER (WHERE status = 'IN_REVIEW')::text AS in_review,
            COUNT(*) FILTER (WHERE status = 'RETURNED')::text AS returned,
            COUNT(*) FILTER (WHERE status = 'APPROVED')::text AS approved
     FROM submissions`
  )
  const n = (v: string | undefined) => parseInt(v ?? "0", 10)
  return {
    total: n(row?.total),
    draft: n(row?.draft),
    inReview: n(row?.in_review),
    returned: n(row?.returned),
    approved: n(row?.approved),
  }
}

async function getDesks(): Promise<{ desks: DocketDesk[]; unassigned: number }> {
  const rows = await query<{ stage: ReviewStage; waiting: string }>(
    `SELECT current_stage AS stage, COUNT(*)::text AS waiting
     FROM submissions
     WHERE status = 'IN_REVIEW' AND current_stage IS NOT NULL
     GROUP BY current_stage`
  )
  const map = new Map(rows.map((r) => [r.stage, parseInt(r.waiting, 10)]))
  const desks: DocketDesk[] = (["HOD", "DEAN", "HEAD_PGSR"] as const).map(
    (stage) => ({ stage, waiting: map.get(stage) ?? 0 })
  )

  const [un] = await query<{ count: string }>(
    `SELECT COUNT(*)::text AS count
     FROM submissions s
     WHERE s.status = 'IN_REVIEW' AND NOT EXISTS (
       SELECT 1 FROM users u
       WHERE u.status AND u.email <> s.erp_id AND (
         (s.current_stage = 'HOD' AND u.role = 'HOD' AND u.department_id = s.department_id) OR
         (s.current_stage = 'DEAN' AND u.role = 'FACULTY_DEAN' AND u.faculty_id = s.faculty_id) OR
         (s.current_stage = 'HEAD_PGSR' AND u.role = 'SUPER_ADMIN')
       )
     )`
  )
  return { desks, unassigned: parseInt(un?.count ?? "0", 10) }
}

async function getSeries(): Promise<DocketMonth[]> {
  // One row per calendar month for the last 12 months — generate_series keeps
  // quiet months at zero instead of dropping them (sparse tables matter here).
  return query<DocketMonth>(
    `WITH months AS (
       SELECT date_trunc('month', CURRENT_DATE) - (n || ' months')::interval AS m
       FROM generate_series(11, 0, -1) AS n
     ),
     filed AS (
       SELECT date_trunc('month', submitted_at) AS m, COUNT(*) AS c
       FROM submissions
       WHERE submitted_at IS NOT NULL
       GROUP BY 1
     ),
     decided AS (
       SELECT date_trunc('month', decided_at) AS m, COUNT(*) AS c
       FROM submission_reviews
       GROUP BY 1
     )
     SELECT to_char(months.m, 'FMMonth YYYY') AS label,
            to_char(months.m, 'Mon') AS tick,
            COALESCE(filed.c, 0)::int AS filed,
            COALESCE(decided.c, 0)::int AS decided
     FROM months
     LEFT JOIN filed ON filed.m = months.m
     LEFT JOIN decided ON decided.m = months.m
     ORDER BY months.m`
  )
}

async function getByFaculty() {
  return query<{ label: string; value: number }>(
    `SELECT COALESCE(NULLIF(TRIM(s.faculty), ''), 'Unassigned') AS label,
            COUNT(*)::int AS value
     FROM submissions s
     GROUP BY 1
     ORDER BY value DESC
     LIMIT 7`
  )
}

async function getRows(): Promise<DocketRow[]> {
  return query<DocketRow>(
    `SELECT s.id, s.applicant_name, s.faculty, s.department,
            s.faculty_id, s.department_id, f.title AS framework_title,
            s.status, s.current_stage AS waiting_on, s.review_round,
            s.submitted_at, s.updated_at,
            COALESCE((
              SELECT array_agg(DISTINCT r.stage)
              FROM submission_reviews r
              WHERE r.submission_id = s.id
                AND r.review_round = s.review_round
                AND r.decision IN ('APPROVED', 'SKIPPED')
            ), '{}') AS stages_done,
            (s.status = 'IN_REVIEW' AND NOT EXISTS (
              SELECT 1 FROM users u
              WHERE u.status AND u.email <> s.erp_id AND (
                (s.current_stage = 'HOD' AND u.role = 'HOD' AND u.department_id = s.department_id) OR
                (s.current_stage = 'DEAN' AND u.role = 'FACULTY_DEAN' AND u.faculty_id = s.faculty_id) OR
                (s.current_stage = 'HEAD_PGSR' AND u.role = 'SUPER_ADMIN')
              )
            )) AS no_reviewer_assigned
     FROM submissions s
     JOIN frameworks f ON f.id = s.framework_id
     ORDER BY s.updated_at DESC
     LIMIT 25`
  )
}

export async function getDocket(): Promise<DocketData> {
  const [counts, { desks, unassigned }, series, byFaculty, rows] =
    await Promise.all([
      getCounts(),
      getDesks(),
      getSeries(),
      getByFaculty(),
      getRows(),
    ])
  return { counts, desks, unassigned, series, byFaculty, rows }
}
