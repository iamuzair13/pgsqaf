import pool from "@/lib/db"
import { fetchSapEmployee } from "@/lib/sap"
import type { PatchSubmissionInput } from "@/schemas/submission"
import { calculateSubmission } from "@/server/scoring/calculate"
import {
  ConflictError,
  BadRequestError,
  NotFoundError,
  NotEditableError,
  RoutingUnresolvedError,
  NoEligibleReviewerError,
} from "@/server/http/errors"
import {
  planStart,
  type RoutingContext,
} from "@/server/workflow/stages"
import { notifyWorkflowEvent } from "@/server/services/notify"
import * as repo from "@/server/repos/submissions.repo"
import * as reviewersRepo from "@/server/repos/reviewers.repo"
import * as reviewsRepo from "@/server/repos/reviews.repo"

const MAX_ATTACHMENT_BYTES = 7_000_000 // ~5 MB base64

const EDITABLE: ReadonlySet<string> = new Set(["DRAFT", "RETURNED"])

type IndicatorRow = { id: number; criteria_id: number; require_attachment: boolean; response_type?: string; total_weight: number }
type RubricRow = { id: number; criteria_id: number; score: number }
type AnswerRow = { indicator_id: number; rubric_id: number | null; score: number | null }

/** TYPED-model: does a stored answer satisfy its indicator's response_type? */
function typedAnswered(
  responseType: string,
  a: { response: string | null; answer_bool: boolean | null; answer_number: number | null } | undefined
): boolean {
  if (!a) return false
  switch (responseType) {
    case "YES_NO":
      return a.answer_bool !== null && a.answer_bool !== undefined
    case "NUMERIC":
      return a.answer_number !== null && a.answer_number !== undefined
    default: // TEXT
      return !!a.response && a.response.trim().length > 0
  }
}

export function scoreRows(indicators: IndicatorRow[], rubrics: RubricRow[], answers: AnswerRow[]) {
  const criteriaMap = new Map<number, number>()
  for (const i of indicators) criteriaMap.set(Number(i.criteria_id), Number(i.total_weight))
  return calculateSubmission({
    criteria: [...criteriaMap.entries()].map(([id, w]) => ({ id, total_weight: w })),
    indicators: indicators.map((i) => ({ id: Number(i.id), criteria_id: Number(i.criteria_id) })),
    rubrics: rubrics.map((r) => ({ id: Number(r.id), criteria_id: Number(r.criteria_id), score: Number(r.score) })),
    answers: answers.map((a) => ({
      indicator_id: Number(a.indicator_id),
      rubric_id: a.rubric_id === null ? null : Number(a.rubric_id),
      score: a.score === null ? null : Number(a.score),
    })),
  })
}

/**
 * Resolve the routing FKs from the free-text SAP snapshot (§11.4).
 *
 * Department-primary: applicants normally carry only a department in SAP.
 * A name must match exactly one row to resolve; ambiguous or missing
 * matches leave the id NULL and submit is refused with ROUTING_UNRESOLVED.
 * When the department resolves, `faculty_id` is derived from the
 * department's own FK — the org structure is authoritative, so the
 * (usually absent) SAP faculty name is not needed.
 */
async function resolveRoutingIds(
  facultyName: string,
  departmentName: string
): Promise<{ facultyId: number | null; departmentId: number | null }> {
  // Faculty name match is still useful to narrow ambiguous department names
  // (and as a fallback when SAP carries only a faculty).
  const facIds = facultyName.trim()
    ? await repo.findFacultyIdsByName(facultyName)
    : []
  const facultyNameId = facIds.length === 1 ? Number(facIds[0].id) : null

  let depRows = departmentName.trim()
    ? await repo.findDepartmentRowsByName(departmentName, facultyNameId)
    : []
  if (!depRows.length && departmentName.trim()) {
    // SAP names are inconsistent ("Dept of X" vs "Department of X") —
    // normalized match, still unique-only.
    depRows = await repo.findDepartmentRowsByNormalizedName(departmentName, facultyNameId)
  }

  if (depRows.length === 1) {
    return {
      facultyId: Number(depRows[0].faculty_id),
      departmentId: Number(depRows[0].id),
    }
  }
  return { facultyId: facultyNameId, departmentId: null }
}

/** All active assignments relevant to a routing — the RoutingContext input. */
async function routingContext(
  applicantEmail: string,
  facultyId: number | null,
  departmentId: number | null
): Promise<RoutingContext> {
  // submissions.faculty_id/department_id are BIGINT → arrive as strings;
  // users.* scope columns are INTEGER → numbers. assigneesFor compares
  // with === so both sides must be real numbers or '3' === 3 silently
  // finds no reviewer.
  const rows = await reviewersRepo.listRelevant(facultyId, departmentId)
  return {
    applicantEmail,
    facultyId: facultyId == null ? null : Number(facultyId),
    departmentId: departmentId == null ? null : Number(departmentId),
    assignments: rows.map((a) => ({
      email: a.email,
      role: a.role,
      facultyId: a.faculty_id == null ? null : Number(a.faculty_id),
      departmentId: a.department_id == null ? null : Number(a.department_id),
      active: a.active,
    })),
  }
}

export async function start(email: string, frameworkId: number, fallbackName: string) {
  const framework = await repo.findPublishedFramework(frameworkId)
  if (!framework.length) {
    throw new NotFoundError("Published framework not found")
  }

  const erpId = email.toLowerCase()

  const existing = await repo.findDraftSubmission(erpId, frameworkId)
  if (existing.length) {
    return { id: existing[0].id, existing: true }
  }

  // Any signed-in user can appraise — DB admins and SAP-verified employees
  // alike. SAP enriches the snapshot when a record exists; it is not a gate.
  const employee = await fetchSapEmployee(email)

  const faculty = employee?.faculty ?? ""
  const department = employee?.department ?? ""
  const { facultyId, departmentId } = await resolveRoutingIds(faculty, department)

  const created = await repo.createSubmission({
    erp_id: erpId,
    applicant_name:
      employee && employee.name !== "Unknown" ? employee.name : fallbackName || erpId,
    applicant_email: employee?.email ?? erpId,
    registration_no: employee?.empId ?? erpId,
    faculty,
    department,
    program: employee?.designation ?? "",
    framework_id: frameworkId,
    faculty_id: facultyId,
    department_id: departmentId,
  })
  return { id: created[0].id }
}

export async function getDetail(submissionId: number, email: string) {
  const submissions = await repo.getSubmissionSummary(submissionId, email.toLowerCase())
  if (!submissions.length) {
    throw new NotFoundError("Submission not found")
  }

  const frameworkId = Number(submissions[0].framework_id)
  const criteria = await repo.listCriteriaForFramework(frameworkId)
  const criteriaIds = criteria.map((c) => Number(c.id))

  const [indicators, rubrics, evals, reviews] = criteriaIds.length
    ? await Promise.all([
        repo.listIndicatorsWithAnswers(submissionId, criteriaIds),
        repo.listRubricsForCriteria(criteriaIds),
        repo.listCriteriaEvals(pool, submissionId),
        reviewsRepo.listForSubmission(submissionId),
      ])
    : [[], [], [], await reviewsRepo.listForSubmission(submissionId)]

  const resultCriteria = criteria.map((item) => ({
    ...item,
    indicators: indicators
      .filter((ind) => Number(ind.criteria_id) === Number(item.id))
      .map((ind) => ({
        id: ind.id,
        criteria_id: ind.criteria_id,
        question: ind.question,
        weight: ind.weight,
        require_attachment: ind.require_attachment,
        response_type: ind.response_type ?? "TEXT",
        display_order: ind.display_order,
        answer:
          ind.rubric_id === null && ind.score === null && !ind.response && !ind.attachment_name &&
          ind.answer_bool === null && ind.answer_number === null
            ? null
            : {
                answer_id: ind.answer_id ?? null,
                indicator_id: ind.id,
                rubric_id: ind.rubric_id,
                score: ind.score,
                response: ind.response ?? "",
                answer_bool: ind.answer_bool ?? null,
                answer_number: ind.answer_number ?? null,
                attachment_name: ind.attachment_name,
                attachment_type: ind.attachment_type,
                attachment_data: ind.attachment_data,
              },
      })),
    rubrics: rubrics.filter((r) => Number(r.criteria_id) === Number(item.id)),
    eval: evals.find((e) => Number(e.criteria_id) === Number(item.id)) ?? null,
  }))

  // The most recent RETURNED decision — the wizard shows it as a banner.
  const latestReturn = reviews.find((r) => r.decision === "RETURNED")

  return {
    ...submissions[0],
    criteria: resultCriteria,
    reviews,
    latest_return_comment: latestReturn?.comment ?? null,
    latest_return_stage: latestReturn?.stage ?? null,
  }
}

export async function save(submissionId: number, email: string, input: PatchSubmissionInput) {
  const client = await pool.connect()
  let submittedStage: string | null = null
  try {
    await client.query("BEGIN")

    const submissionRows = await repo.getSubmissionForUpdate(client, submissionId, email.toLowerCase())
    if (!submissionRows.length) {
      throw new NotFoundError("Submission not found")
    }
    const submission = submissionRows[0]
    if (!EDITABLE.has(submission.status)) {
      throw new NotEditableError("This appraisal is no longer editable")
    }

    // Re-attempt routing resolution while editable and unresolved (§11.4).
    let { faculty_id: facultyId, department_id: departmentId } = submission
    if (departmentId === null) {
      const resolved = await resolveRoutingIds(submission.faculty, submission.department)
      facultyId = resolved.facultyId ?? facultyId
      departmentId = resolved.departmentId ?? departmentId
      if (facultyId !== submission.faculty_id || departmentId !== submission.department_id) {
        await repo.updateRoutingIds(client, submissionId, facultyId, departmentId)
      }
    }

    const frameworkId = submission.framework_id
    const isTyped = submission.eval_model === "TYPED"
    // Sequential — one transaction client cannot run queries concurrently.
    const indicatorRows = await repo.listIndicatorsForFramework(client, frameworkId)
    const rubricRows = await repo.listRubricsForFramework(client, frameworkId)
    const criteriaRows = await repo.listCriteriaForFrameworkScoped(client, frameworkId)
    const criteriaIds = new Set(criteriaRows.map((c) => Number(c.id)))

    const indicatorMap = new Map(indicatorRows.map((r) => [Number(r.id), r]))
    const rubricMap = new Map(rubricRows.map((r) => [Number(r.id), r]))
    const normalized = new Map<number, PatchSubmissionInput["answers"][number]>()

    for (const answer of input.answers) {
      const indicator = indicatorMap.get(Number(answer.indicator_id))
      if (!indicator) {
        throw new BadRequestError("An answer does not belong to this framework")
      }

      if (isTyped) {
        // TYPED model: the value must match the configured response_type.
        // rubric picks and per-answer attachments are criterion-level now.
        const rt = indicator.response_type
        const response = rt === "TEXT" ? answer.response.trim() : ""
        normalized.set(Number(answer.indicator_id), {
          ...answer,
          indicator_id: Number(answer.indicator_id),
          rubric_id: null,
          score: null,
          response,
          answer_bool: rt === "YES_NO" ? (answer.answer_bool ?? null) : null,
          answer_number: rt === "NUMERIC" ? (answer.answer_number ?? null) : null,
          attachment_name: null,
          attachment_type: null,
          attachment_data: null,
        })
        continue
      }

      const rubricId = answer.rubric_id ?? null
      const rubric = rubricId === null ? null : rubricMap.get(Number(rubricId))
      if (rubric && Number(rubric.criteria_id) !== Number(indicator.criteria_id)) {
        throw new BadRequestError("An invalid rubric was selected")
      }
      if (answer.attachment_data && answer.attachment_data.length > MAX_ATTACHMENT_BYTES) {
        throw new BadRequestError("An attachment exceeds the 5 MB limit")
      }
      normalized.set(Number(answer.indicator_id), {
        ...answer,
        indicator_id: Number(answer.indicator_id),
        rubric_id: rubric ? Number(rubric.id) : null,
        score: rubric ? Number(rubric.score) : null,
        response: answer.response.trim(),
        attachment_name: answer.attachment_name ?? null,
        attachment_type: answer.attachment_type ?? null,
        attachment_data: answer.attachment_data ?? null,
      })
    }

    for (const answer of normalized.values()) {
      await repo.upsertAnswer(client, submissionId, answer)
    }

    // Criterion-level evals (TYPED only): manual rubric grade + evidence
    // toggle. The score is always snapshot from the rubric row — the client
    // cannot send one.
    if (isTyped) {
      for (const ev of input.criteria_evals) {
        const criteriaId = Number(ev.criteria_id)
        if (!criteriaIds.has(criteriaId)) {
          throw new BadRequestError("An evaluation does not belong to this framework")
        }
        const rubricId = ev.rubric_id ?? null
        const rubric = rubricId === null ? null : rubricMap.get(Number(rubricId))
        if (rubricId !== null && (!rubric || Number(rubric.criteria_id) !== criteriaId)) {
          throw new BadRequestError("An invalid rubric was selected")
        }
        if (ev.evidence_data && ev.evidence_data.length > MAX_ATTACHMENT_BYTES) {
          throw new BadRequestError("An attachment exceeds the 5 MB limit")
        }
        // YES→NO keeps the stored file (retained, not deleted) so a flip
        // back to YES restores it — the flag alone controls availability.
        await repo.upsertCriteriaEval(client, submissionId, {
          criteria_id: criteriaId,
          rubric_id: rubric ? Number(rubric.id) : null,
          score: rubric ? Number(rubric.score) : null,
          evidence_flag: ev.evidence_flag ?? null,
          evidence_name: ev.evidence_name ?? null,
          evidence_type: ev.evidence_type ?? null,
          evidence_data: ev.evidence_data ?? null,
        })
      }
    }

    // Score over the FULL stored answer set, so partial saves still produce
    // correct progress and submit-validation sees previously saved answers.
    const stored = await repo.listAnswers(client, submissionId)
    const storedMap = new Map(stored.map((a) => [Number(a.indicator_id), a]))

    // TYPED progress = % of indicators with a valid typed response — no
    // scoring formula, no weights (business rule §2/§3).
    const typedProgress = indicatorRows.length
      ? Math.round(
          (indicatorRows.filter((i) =>
            typedAnswered(i.response_type, storedMap.get(Number(i.id)))
          ).length /
            indicatorRows.length) *
            100
        )
      : 0

    const scored = isTyped
      ? { progress: typedProgress, total: null as number | null }
      : scoreRows(indicatorRows, rubricRows, stored)

    if (input.action === "submit") {
      let missing: number[] = []
      let missingCriteria = 0
      if (isTyped) {
        missing = indicatorRows
          .filter((i) => !typedAnswered(i.response_type, storedMap.get(Number(i.id))))
          .map((i) => Number(i.id))
        const evalMap = new Map(
          (await repo.listCriteriaEvals(client, submissionId)).map((e) => [
            Number(e.criteria_id),
            e,
          ])
        )
        missingCriteria = criteriaRows.filter((c) => {
          const e = evalMap.get(Number(c.id))
          return !e?.rubric_id || e.evidence_flag === null || e.evidence_flag === undefined
        }).length
      } else {
        missing = indicatorRows.filter((indicator) => {
          const answer = storedMap.get(Number(indicator.id))
          return !answer?.rubric_id || (indicator.require_attachment && !answer.attachment_name)
        }).map((i) => Number(i.id))
      }

      // Persist draft progress even when submit validation fails —
      // the applicant's work is never lost on a failed submit attempt.
      const persistProgress = () =>
        repo
          .updateDraftProgress(client, submissionId, scored.progress)
          .then(() => client.query("COMMIT"))

      if (missing.length || missingCriteria) {
        await persistProgress()
        throw new BadRequestError(
          isTyped
            ? `Complete all indicator responses, rubric grades and evidence selections (${missing.length + missingCriteria} remaining)`
            : `Complete all ratings and required attachments (${missing.length} remaining)`,
          { missing }
        )
      }

      // The department is the one routing id the chain cannot start
      // without — HOD assignment matching needs it (§11.4).
      if (departmentId === null) {
        await persistProgress()
        throw new RoutingUnresolvedError(
          "Your department could not be matched for review routing — contact the Head PGSR",
          { faculty_id: facultyId, department_id: departmentId }
        )
      }

      const ctx = await routingContext(email, facultyId, departmentId)
      const plan = planStart(ctx)
      if (!plan.ok) {
        await persistProgress()
        throw new NoEligibleReviewerError(
          `No reviewer is assigned for the ${plan.stage} stage yet — contact the Head PGSR`,
          { stage: plan.stage }
        )
      }

      await repo.markInReview(client, submissionId, plan.first, scored.progress, scored.total)
      const newRound = submission.review_round + 1
      for (const stage of plan.skipped) {
        await reviewsRepo.insertReview(client, {
          submission_id: submissionId,
          review_round: newRound,
          stage,
          decision: "SKIPPED",
          reviewer_email: email.toLowerCase(),
          reviewer_name: null,
          comment: null,
          reason: "APPLICANT_HOLDS_ROLE",
        })
      }
      await client.query("COMMIT")
      submittedStage = plan.first
      return {
        success: true,
        status: "IN_REVIEW" as const,
        current_stage: plan.first,
        progress: scored.progress,
        total_score: scored.total,
      }
    }

    await repo.updateDraftProgress(client, submissionId, scored.progress)
    await client.query("COMMIT")

    return {
      success: true,
      status: submission.status as "DRAFT" | "RETURNED",
      progress: scored.progress,
      total_score: null,
    }
  } catch (err) {
    await client.query("ROLLBACK").catch(() => {})
    throw err
  } finally {
    client.release()
    // Notification hook point (§17) — outside the transaction.
    if (submittedStage) {
      void notifyWorkflowEvent("SUBMITTED_TO_STAGE", {
        submissionId,
        stage: submittedStage,
        applicantEmail: email.toLowerCase(),
      }).catch(() => {})
    }
  }
}

export async function remove(submissionId: number, email: string) {
  const deleted = await repo.deleteDraftSubmission(submissionId, email.toLowerCase())
  if (!deleted) {
    throw new ConflictError("Only draft submissions can be deleted")
  }
  return { success: true }
}

/* ------------------------------ admin side ------------------------------ */

export async function listPipeline(filters: repo.PipelineFilters) {
  const { data, total } = await repo.listPipeline(filters)
  return { data, page: filters.page, pageSize: filters.pageSize, total }
}

/**
 * SUPER_ADMIN routing fix for unresolved/incorrect routing (§15.4).
 * Writes routing ids only — never touches status, stage or history.
 * Omitted fields keep their current value; null clears the field.
 */
export async function updateRouting(
  submissionId: number,
  input: { faculty_id?: number | null; department_id?: number | null }
) {
  const rows = await repo.getSubmissionStatus(submissionId)
  if (!rows.length) throw new NotFoundError("Submission not found")
  const current = rows[0]
  if (!EDITABLE.has(current.status) && current.status !== "IN_REVIEW") {
    throw new ConflictError("Routing can only be changed while the submission is open")
  }
  const facultyId = input.faculty_id !== undefined ? input.faculty_id : current.faculty_id
  const departmentId = input.department_id !== undefined ? input.department_id : current.department_id
  await repo.updateRoutingIds(pool, submissionId, facultyId, departmentId)
  return { id: submissionId, faculty_id: facultyId, department_id: departmentId }
}
