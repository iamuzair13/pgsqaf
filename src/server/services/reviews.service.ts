import pool from "@/lib/db"
import type { ReviewDecisionInput, ReviewInboxQuery } from "@/schemas/review"
import {
  NotFoundError,
  InvalidStageError,
  NotAuthorizedForStageError,
  SelfReviewError,
} from "@/server/http/errors"
import {
  assigneesFor,
  canAct,
  nextStage,
  type ReviewerAssignment,
  type RoutingContext,
} from "@/server/workflow/stages"
import type { ReviewStage } from "@/types/workflow"
import { notifyWorkflowEvent } from "@/server/services/notify"
import { scoreRows } from "@/server/services/submissions.service"
import * as submissionsRepo from "@/server/repos/submissions.repo"
import * as reviewersRepo from "@/server/repos/reviewers.repo"
import * as reviewsRepo from "@/server/repos/reviews.repo"

const norm = (email: string) => email.trim().toLowerCase()

/** Routing context built from ALL active relevant assignments (§11.3). */
async function ctxFor(
  erpId: string,
  facultyId: number | null,
  departmentId: number | null
): Promise<RoutingContext> {
  // Coerce at the boundary: submissions.*_id are BIGINT (pg → string),
  // users.*_id are INTEGER (pg → number). assigneesFor compares with
  // === — one unnormalized caller finds zero reviewers.
  const fac = facultyId == null ? null : Number(facultyId)
  const dept = departmentId == null ? null : Number(departmentId)
  const rows = await reviewersRepo.listRelevant(fac, dept)
  return {
    applicantEmail: erpId,
    facultyId: fac,
    departmentId: dept,
    assignments: rows.map((a) => ({
      email: a.email,
      role: a.role,
      facultyId: a.faculty_id == null ? null : Number(a.faculty_id),
      departmentId: a.department_id == null ? null : Number(a.department_id),
      active: a.active,
    })),
  }
}

export async function inbox(
  email: string,
  assignments: ReviewerAssignment[],
  filters: ReviewInboxQuery
) {
  const { page, pageSize } = filters
  const { data, total } =
    filters.tab === "decided"
      ? await reviewsRepo.decidedInbox(email, filters)
      : await reviewsRepo.pendingInbox(email, assignments, filters)
  return { data, page, pageSize, total }
}

export async function summary(email: string, assignments: ReviewerAssignment[]) {
  const counts = await reviewsRepo.pendingSummary(email, assignments)
  const byStage = { HOD: 0, DEAN: 0, HEAD_PGSR: 0, ...counts }
  return {
    ...byStage,
    total: byStage.HOD + byStage.DEAN + byStage.HEAD_PGSR,
  }
}

/**
 * Access rule for reviewer reads: the caller can act at the submission's
 * current stage, or has previously decided on it. Anything else is a 404 —
 * the existence of the submission must not leak outside its scope (§14.3).
 */
async function assertReadable(submissionId: number, email: string) {
  const rows = await reviewsRepo.getSubmissionRow(submissionId)
  const submission = rows[0]
  if (!submission) throw new NotFoundError("Submission not found")

  let allowed = false
  if (submission.status === "IN_REVIEW" && submission.current_stage) {
    const ctx = await ctxFor(
      String(submission.erp_id),
      submission.faculty_id == null ? null : Number(submission.faculty_id),
      submission.department_id == null ? null : Number(submission.department_id)
    )
    allowed = canAct(submission.current_stage as ReviewStage, email, ctx)
  }
  if (!allowed) {
    allowed = await reviewsRepo.hasDecisionBy(submissionId, norm(email))
  }
  if (!allowed) throw new NotFoundError("Submission not found")

  return submission
}

export async function detail(email: string, submissionId: number) {
  const submission = await assertReadable(submissionId, email)

  const frameworkId = Number(submission.framework_id)
  const criteria = await submissionsRepo.listCriteriaForFramework(frameworkId)
  const criteriaIds = criteria.map((c) => Number(c.id))

  const evalModel = submission.eval_model === "TYPED" ? "TYPED" : "LEGACY"

  const [indicatorRows, rubricRows, evalRows, reviews] = await Promise.all([
    criteriaIds.length
      ? submissionsRepo.listIndicatorsWithAnswers(submissionId, criteriaIds)
      : Promise.resolve([]),
    criteriaIds.length
      ? submissionsRepo.listRubricsForCriteria(criteriaIds)
      : Promise.resolve([]),
    evalModel === "TYPED"
      ? submissionsRepo.listCriteriaEvals(pool, submissionId)
      : Promise.resolve([]),
    reviewsRepo.listForSubmission(submissionId),
  ])

  // TYPED submissions carry no computed score — the criterion grade is the
  // evaluator's manual rubric pick (eval.score). LEGACY keeps the formula.
  const scored = evalModel === "TYPED" ? null : scoreRows(
    indicatorRows.map((i) => ({
      id: Number(i.id),
      criteria_id: Number(i.criteria_id),
      require_attachment: Boolean(i.require_attachment),
      total_weight: Number(
        criteria.find((c) => Number(c.id) === Number(i.criteria_id))?.total_weight ?? 0
      ),
    })),
    rubricRows.map((r) => ({
      id: Number(r.id),
      criteria_id: Number(r.criteria_id),
      score: Number(r.score),
    })),
    indicatorRows.map((i) => ({
      indicator_id: Number(i.id),
      rubric_id: i.rubric_id === null ? null : Number(i.rubric_id),
      score: i.score === null ? null : Number(i.score),
    }))
  )

  const evalMap = new Map(evalRows.map((e) => [Number(e.criteria_id), e]))

  const canDecide =
    submission.status === "IN_REVIEW" &&
    submission.current_stage !== null &&
    (await ctxFor(
      String(submission.erp_id),
      submission.faculty_id == null ? null : Number(submission.faculty_id),
      submission.department_id == null ? null : Number(submission.department_id)
    ).then((ctx) => canAct(submission.current_stage as ReviewStage, email, ctx)))

  const resultCriteria = criteria.map((item) => {
    const evalRow = evalMap.get(Number(item.id))
    return {
      ...item,
      score: scored?.perCriterion.find((p) => p.criteria_id === Number(item.id)) ?? null,
      // Criterion-level grade + evidence (TYPED). The file is only exposed
      // while evidence_flag is true — a retained YES→NO file stays hidden.
      eval: evalRow
        ? {
            rubric_id: evalRow.rubric_id,
            score: evalRow.score,
            evidence_flag: evalRow.evidence_flag,
            evidence:
              evalRow.evidence_flag === true && evalRow.evidence_name
                ? {
                    name: evalRow.evidence_name,
                    type: evalRow.evidence_type,
                    data: evalRow.evidence_data,
                  }
                : null,
          }
        : null,
      indicators: indicatorRows
        .filter((ind) => Number(ind.criteria_id) === Number(item.id))
        .map((ind) => ({
          id: ind.id,
          criteria_id: ind.criteria_id,
          question: ind.question,
          weight: ind.weight,
          require_attachment: ind.require_attachment,
          response_type: ind.response_type ?? "TEXT",
          display_order: ind.display_order,
          // Attachment METADATA only — bytes come from the streaming route (§15.3).
          answer:
            ind.rubric_id === null && ind.score === null && !ind.response &&
            !ind.attachment_name && ind.answer_bool === null && ind.answer_number === null
              ? null
              : {
                  answer_id: ind.answer_id ?? null,
                  indicator_id: ind.id,
                  rubric_id: ind.rubric_id,
                  score: ind.score,
                  response: ind.response ?? "",
                  answer_bool: ind.answer_bool ?? null,
                  answer_number: ind.answer_number ?? null,
                  attachment: ind.attachment_name
                    ? {
                        name: ind.attachment_name,
                        type: ind.attachment_type,
                        approx_size: typeof ind.attachment_data === "string" ? ind.attachment_data.length : null,
                      }
                    : null,
                },
        })),
      rubrics: rubricRows.filter((r) => Number(r.criteria_id) === Number(item.id)),
    }
  })

  return {
    id: submission.id,
    status: submission.status,
    current_stage: submission.current_stage,
    review_round: submission.review_round,
    progress: submission.progress,
    total_score: submission.total_score,
    submitted_at: submission.submitted_at,
    returned_at: submission.returned_at,
    approved_at: submission.approved_at,
    updated_at: submission.updated_at,
    applicant: {
      name: submission.applicant_name,
      email: submission.applicant_email,
      registration_no: submission.registration_no,
      faculty: submission.faculty,
      department: submission.department,
      program: submission.program,
    },
    framework: {
      id: submission.framework_id,
      title: submission.framework_title,
      version: submission.framework_version,
      description: submission.framework_description,
    },
    criteria: resultCriteria,
    eval_model: evalModel,
    scores: scored ? { perCriterion: scored.perCriterion, total: scored.total } : null,
    reviews,
    can_decide: canDecide,
  }
}

export async function decide(
  email: string,
  reviewerName: string | null,
  submissionId: number,
  input: ReviewDecisionInput
) {
  const actor = norm(email)
  const client = await pool.connect()
  let event: { type: "SUBMITTED_TO_STAGE" | "RETURNED" | "APPROVED"; stage?: string } | null = null
  try {
    await client.query("BEGIN")

    const rows = await reviewsRepo.getSubmissionForUpdateById(client, submissionId)
    if (!rows.length) throw new NotFoundError("Submission not found")
    const submission = rows[0]

    const ctx = await ctxFor(submission.erp_id, submission.faculty_id, submission.department_id)

    // No relation to this submission → 404 (do not leak existence).
    const related =
      (submission.status === "IN_REVIEW" &&
        submission.current_stage !== null &&
        assigneesFor(submission.current_stage, ctx).some((a) => a.email.toLowerCase() === actor)) ||
      (await reviewsRepo.hasDecisionBy(submissionId, actor))
    if (!related) throw new NotFoundError("Submission not found")

    // Stale-safe: the decision lands only while the claimed stage is current.
    if (submission.status !== "IN_REVIEW" || submission.current_stage !== input.stage) {
      throw new InvalidStageError()
    }
    if (norm(submission.erp_id) === actor) {
      throw new SelfReviewError()
    }
    if (!canAct(input.stage, actor, ctx)) {
      throw new NotAuthorizedForStageError()
    }

    await reviewsRepo.insertReview(client, {
      submission_id: submissionId,
      review_round: submission.review_round,
      stage: input.stage,
      decision: input.decision,
      reviewer_email: actor,
      reviewer_name: reviewerName,
      comment: input.comment ?? null,
      reason: null,
    })

    let result: { status: "IN_REVIEW" | "APPROVED" | "RETURNED"; current_stage: ReviewStage | null }

    if (input.decision === "RETURNED") {
      await reviewsRepo.markReturned(client, submissionId)
      result = { status: "RETURNED", current_stage: null }
      event = { type: "RETURNED", stage: input.stage }
    } else {
      const { next, skipped } = nextStage(input.stage, ctx)
      const newRound = submission.review_round
      for (const stage of skipped) {
        await reviewsRepo.insertReview(client, {
          submission_id: submissionId,
          review_round: newRound,
          stage,
          decision: "SKIPPED",
          reviewer_email: norm(submission.erp_id),
          reviewer_name: null,
          comment: null,
          reason: "APPLICANT_HOLDS_ROLE",
        })
      }
      if (next === null) {
        await reviewsRepo.markApproved(client, submissionId)
        result = { status: "APPROVED", current_stage: null }
        event = { type: "APPROVED" }
      } else {
        await reviewsRepo.advanceStage(client, submissionId, next)
        result = { status: "IN_REVIEW", current_stage: next }
        event = { type: "SUBMITTED_TO_STAGE", stage: next }
      }
    }

    await client.query("COMMIT")
    return result
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {})
    throw err
  } finally {
    client.release()
    if (event) {
      void notifyWorkflowEvent(event.type, {
        submissionId,
        stage: event.stage,
        reviewerEmail: actor,
      }).catch(() => {})
    }
  }
}

/**
 * Reviewer attachment download — same access rule as detail(). Returns the
 * raw stored fields; the route decodes and streams (§15.3).
 */
export async function attachment(email: string, submissionId: number, answerId: number) {
  await assertReadable(submissionId, email)
  const rows = await reviewsRepo.getAnswerAttachment(submissionId, answerId)
  const row = rows[0]
  if (!row || !row.attachment_data) throw new NotFoundError("Attachment not found")
  return row
}
