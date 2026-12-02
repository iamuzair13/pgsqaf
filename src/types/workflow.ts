/**
 * Approval-workflow domain types (CONTEXT.md §11–§13).
 *
 * Status model:
 *   DRAFT | RETURNED | IN_REVIEW | APPROVED   (+ legacy SUBMITTED — never written)
 * current_stage is non-NULL iff status = 'IN_REVIEW' (DB CHECK).
 */

export const REVIEW_STAGES = ["HOD", "DEAN", "HEAD_PGSR"] as const;
export type ReviewStage = (typeof REVIEW_STAGES)[number];

export const REVIEW_DECISIONS = ["APPROVED", "RETURNED", "SKIPPED"] as const;
export type ReviewDecision = (typeof REVIEW_DECISIONS)[number];

/** 'SUBMITTED' is a legacy value that may still exist on old rows. */
export type SubmissionStatus =
  | "DRAFT"
  | "RETURNED"
  | "IN_REVIEW"
  | "APPROVED"
  | "SUBMITTED";

/** Statuses in which the applicant may edit answers (and only DRAFT may be deleted). */
export const EDITABLE_STATUSES: readonly SubmissionStatus[] = ["DRAFT", "RETURNED"];

/* ------------------------------------------------------------------ */
/*  Reviewer assignment — a users row projected onto a review stage    */
/*  (users.role → stage: HOD→HOD, FACULTY_DEAN→DEAN, SUPER_ADMIN→HEAD_PGSR) */
/* ------------------------------------------------------------------ */

export interface ReviewerAssignmentRow {
  id: number;
  email: string;
  full_name: string | null;
  role: ReviewStage;
  faculty_id: number | null;
  department_id: number | null;
  active: boolean;
  created_at: string;
}

/** Shape returned to the UI in GET /api/profile → reviewer_roles. */
export interface ReviewerRole {
  stage: ReviewStage;
  faculty_id: number | null;
  department_id: number | null;
  faculty_name: string | null;
  department_name: string | null;
}

/* ------------------------------------------------------------------ */
/*  Review history (submission_reviews row)                            */
/* ------------------------------------------------------------------ */

export interface SubmissionReview {
  id: number;
  submission_id: number;
  review_round: number;
  stage: ReviewStage;
  decision: ReviewDecision;
  reviewer_email: string;
  reviewer_name: string | null;
  comment: string | null;
  reason: string | null;
  decided_at: string;
}

/* ------------------------------------------------------------------ */
/*  Labels — the single place user-facing copy for the workflow lives  */
/* ------------------------------------------------------------------ */

export const STAGE_LABEL: Record<ReviewStage, string> = {
  HOD: "HOD",
  DEAN: "Faculty Dean",
  HEAD_PGSR: "Head PGSR",
};

export const DECISION_LABEL: Record<ReviewDecision, string> = {
  APPROVED: "Approved",
  RETURNED: "Returned",
  SKIPPED: "Not required",
};

export const SUBMISSION_STATUS_LABEL: Record<SubmissionStatus, string> = {
  DRAFT: "Draft",
  RETURNED: "Returned for revision",
  IN_REVIEW: "In review",
  APPROVED: "Approved",
  SUBMITTED: "Submitted",
};

/** "Draft" · "Returned for revision" · "With HOD" · "With Dean PGSR" · "Approved". */
export function submissionStatusLabel(
  status: SubmissionStatus,
  stage: ReviewStage | null
): string {
  if (status === "IN_REVIEW" && stage) return `With ${STAGE_LABEL[stage]}`;
  return SUBMISSION_STATUS_LABEL[status];
}
