import { apiClient } from "@/lib/api"
import type { Rubric, SubmissionCriteria } from "@/types"
import type {
  ReviewStage,
  SubmissionReview,
  SubmissionStatus,
} from "@/types/workflow"

/* ------------------------------------------------------------------ */
/*  Wire shapes (only this file knows them)                            */
/* ------------------------------------------------------------------ */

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
  status: SubmissionStatus
  current_stage: ReviewStage | null
  review_round: number
  submitted_at: string | null
  my_decision: string | null
  my_decided_at: string | null
}

export interface InboxResult {
  data: InboxRow[]
  page: number
  pageSize: number
  total: number
}

export interface ReviewSummary {
  HOD: number
  DEAN: number
  HEAD_PGSR: number
  total: number
}

/** Reviewer-facing answer — attachment metadata only; bytes stream separately. */
export interface ReviewAnswer {
  answer_id: number | null
  indicator_id: number
  rubric_id: number | null
  score: number | null
  response: string
  answer_bool?: boolean | null
  answer_number?: number | null
  attachment: { name: string; type: string | null; approx_size: number | null } | null
}

export interface ReviewIndicator {
  id: number
  criteria_id: number
  question: string
  weight: number | string
  require_attachment: boolean
  response_type?: string
  display_order: number
  answer: ReviewAnswer | null
}

/** Criterion-level eval for TYPED submissions (reviewer view). */
export interface ReviewCriteriaEval {
  rubric_id: number | null
  score: number | null
  evidence_flag: boolean | null
  evidence: { name: string; type: string | null; data: string | null } | null
}

export interface ReviewCriterion extends Omit<SubmissionCriteria, "indicators" | "eval"> {
  indicators: ReviewIndicator[]
  rubrics: Rubric[]
  eval?: ReviewCriteriaEval | null
}

export interface ReviewDetail {
  id: number
  status: SubmissionStatus
  current_stage: ReviewStage | null
  review_round: number
  progress: number
  total_score: number | null
  submitted_at: string | null
  returned_at: string | null
  approved_at: string | null
  updated_at: string
  applicant: {
    name: string
    email: string
    registration_no: string
    faculty: string
    department: string
    program: string
  }
  framework: {
    id: number
    title: string
    version: string
    description: string | null
  }
  criteria: ReviewCriterion[]
  eval_model?: "LEGACY" | "TYPED"
  /** null on TYPED submissions — grades are manual, no computed score. */
  scores: {
    perCriterion: { criteria_id: number; average: number; normalized: number; max_score: number }[]
    total: number | null
  } | null
  reviews: SubmissionReview[]
  can_decide: boolean
}

export interface DecisionInput {
  stage: ReviewStage
  decision: "APPROVED" | "RETURNED"
  comment?: string
}

export interface DecisionResult {
  status: SubmissionStatus
  current_stage: ReviewStage | null
}

/* ------------------------------------------------------------------ */
/*  Fetchers                                                           */
/* ------------------------------------------------------------------ */

export interface InboxQuery {
  tab?: "pending" | "decided"
  stage?: ReviewStage
  q?: string
  page?: number
  pageSize?: number
}

export function fetchInbox(query: InboxQuery) {
  const params = new URLSearchParams()
  if (query.tab) params.set("tab", query.tab)
  if (query.stage) params.set("stage", query.stage)
  if (query.q) params.set("q", query.q)
  params.set("page", String(query.page ?? 1))
  params.set("pageSize", String(query.pageSize ?? 20))
  return apiClient<InboxResult>(`/api/reviews?${params}`)
}

export function fetchReviewSummary() {
  return apiClient<ReviewSummary>("/api/reviews/summary")
}

export function fetchReviewDetail(submissionId: number) {
  return apiClient<ReviewDetail>(`/api/reviews/${submissionId}`)
}

export function postDecision(submissionId: number, input: DecisionInput) {
  return apiClient<DecisionResult>(`/api/reviews/${submissionId}/decision`, {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(input),
  })
}
