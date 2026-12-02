/**
 * Pure approval-workflow stage logic — no DB, no side effects (CONTEXT.md §14.1).
 *
 * The chain is fixed: HOD → DEAN → HEAD_PGSR. An assignment row matches a
 * stage when its scope equals the submission's routing ids:
 *
 *   HOD       → assignment.departmentId = submission.departmentId
 *   DEAN      → assignment.facultyId    = submission.facultyId
 *   HEAD_PGSR → no scope (university-wide)
 *
 * A stage is SKIPPED when the applicant themselves holds the role for that
 * scope (they can't review their own appraisal — the stage is simply not
 * required). HEAD_PGSR is never skipped.
 *
 * Safety rules for decide() callers: scope match (this file), never
 * self-review (this file), and status/stage freshness (the service, under
 * SELECT … FOR UPDATE).
 */
import { REVIEW_STAGES, type ReviewStage } from "@/types/workflow"

export const STAGE_ORDER: readonly ReviewStage[] = REVIEW_STAGES

export interface ReviewerAssignment {
  email: string
  role: ReviewStage
  facultyId: number | null
  departmentId: number | null
  active: boolean
}

export interface RoutingContext {
  /** Applicant's lowercased email (submissions.erp_id). */
  applicantEmail: string
  facultyId: number | null
  departmentId: number | null
  /** All active assignments relevant to this submission (applicant's included). */
  assignments: ReviewerAssignment[]
}

const norm = (email: string | null | undefined): string =>
  (email ?? "").trim().toLowerCase()

const sameEmail = (a: string | null | undefined, b: string | null | undefined) =>
  norm(a) !== "" && norm(a) === norm(b)

/** Assignments that match the stage's scope for this submission (applicant included). */
export function assigneesFor(
  stage: ReviewStage,
  ctx: RoutingContext
): ReviewerAssignment[] {
  return ctx.assignments.filter((a) => {
    if (!a.active || a.role !== stage) return false
    switch (stage) {
      case "HOD":
        return ctx.departmentId !== null && a.departmentId === ctx.departmentId
      case "DEAN":
        return ctx.facultyId !== null && a.facultyId === ctx.facultyId
      case "HEAD_PGSR":
        return true
    }
  })
}

/** Assignees eligible to decide — scope-matched and not the applicant. */
export function eligibleAssigneesFor(
  stage: ReviewStage,
  ctx: RoutingContext
): ReviewerAssignment[] {
  return assigneesFor(stage, ctx).filter(
    (a) => !sameEmail(a.email, ctx.applicantEmail)
  )
}

/**
 * HOD/DEAN only: the applicant holds the role for their own scope, so the
 * stage is not required. HEAD_PGSR is never skipped.
 */
export function isSkipped(stage: ReviewStage, ctx: RoutingContext): boolean {
  if (stage === "HEAD_PGSR") return false
  return assigneesFor(stage, ctx).some((a) =>
    sameEmail(a.email, ctx.applicantEmail)
  )
}

/**
 * First non-skipped stage plus the stages skipped before it, or the first
 * stage that has no eligible reviewer (checked at submit time).
 */
export function planStart(
  ctx: RoutingContext
):
  | { ok: true; first: ReviewStage; skipped: ReviewStage[] }
  | { ok: false; code: "NO_ELIGIBLE_REVIEWER"; stage: ReviewStage } {
  const skipped: ReviewStage[] = []
  for (const stage of STAGE_ORDER) {
    if (isSkipped(stage, ctx)) {
      skipped.push(stage)
      continue
    }
    if (eligibleAssigneesFor(stage, ctx).length === 0) {
      return { ok: false, code: "NO_ELIGIBLE_REVIEWER", stage }
    }
    return { ok: true, first: stage, skipped }
  }
  // Unreachable: HEAD_PGSR is never skipped.
  return { ok: false, code: "NO_ELIGIBLE_REVIEWER", stage: "HEAD_PGSR" }
}

/**
 * Next stage after `current`, skipping per isSkipped. `next: null` means the
 * current stage was the last one (final approval).
 */
export function nextStage(
  current: ReviewStage,
  ctx: RoutingContext
): { next: ReviewStage | null; skipped: ReviewStage[] } {
  const skipped: ReviewStage[] = []
  const start = STAGE_ORDER.indexOf(current) + 1
  for (let i = start; i < STAGE_ORDER.length; i++) {
    const stage = STAGE_ORDER[i]
    if (isSkipped(stage, ctx)) {
      skipped.push(stage)
      continue
    }
    return { next: stage, skipped }
  }
  return { next: null, skipped }
}

/**
 * Rules §11.3 (1)+(2): the actor holds an active scope-matched assignment
 * and is not the applicant. Does NOT check status/stage freshness — that is
 * enforced by the service under FOR UPDATE.
 */
export function canAct(
  stage: ReviewStage,
  actorEmail: string,
  ctx: RoutingContext
): boolean {
  if (sameEmail(actorEmail, ctx.applicantEmail)) return false
  return assigneesFor(stage, ctx).some((a) => sameEmail(a.email, actorEmail))
}
