"use client"

import * as React from "react"
import Link from "next/link"
import { AnimatePresence, motion } from "framer-motion"
import { CheckCircle2, ChevronLeft, ChevronRight, CircleAlert, Send, Undo2 } from "lucide-react"
import { toast } from "sonner"
import type { Rubric, SubmissionAnswer, SubmissionDetail } from "@/types"
import { STAGE_LABEL } from "@/types/workflow"
import { ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { Textarea } from "@/components/ui/textarea"
import { Progress } from "@/components/ui/progress"
import { stepSlide, fadeUp } from "@/lib/motion"
import { useSaveSubmission, useSubmission } from "./hooks"
import {
  emptyEval,
  evalComplete,
  estimateScore,
  missingIndicators,
  missingTyped,
  typedAnswered,
  typedAnswerLabel,
  type EvalDrafts,
} from "./scoring"
import { AttachmentField } from "./AttachmentField"
import { AutosaveStatus, type SaveState } from "./AutosaveStatus"
import { RubricLadder } from "./RubricLadder"
import { ResultView } from "./ResultView"
import { EmptyState, ErrorState, RetryButton } from "./states"

const AUTOSAVE_MS = 800

type Answers = Record<number, SubmissionAnswer>

function emptyAnswer(indicatorId: number): SubmissionAnswer {
  return {
    indicator_id: indicatorId,
    rubric_id: null,
    score: null,
    response: "",
    answer_bool: null,
    answer_number: null,
    attachment_name: null,
    attachment_type: null,
    attachment_data: null,
  }
}

/* ------------------------------------------------------------------ */
/*  Entry point — fetch + branch                                       */
/* ------------------------------------------------------------------ */

export function SubmissionWizard({ id }: { id: number }) {
  const { data, isLoading, isError, error, refetch } = useSubmission(id)

  if (isLoading) {
    return (
      <div className="max-w-3xl mx-auto space-y-5 py-4">
        <Skeleton className="h-20 w-full" />
        <Skeleton className="h-64 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }
  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load submission"
        help={error instanceof Error ? error.message : undefined}
        action={
          <div className="flex gap-2">
            <RetryButton onClick={() => void refetch()} />
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/profile" />}>
              Back to profile
            </Button>
          </div>
        }
      />
    )
  }
  // IN_REVIEW (and the legacy SUBMITTED rows) and APPROVED are read-only;
  // DRAFT and RETURNED open in the editable wizard.
  if (data.status === "IN_REVIEW" || data.status === "SUBMITTED" || data.status === "APPROVED") {
    return <ResultView submission={data} />
  }
  return <DraftWizard key={data.id} submission={data} />
}

/* ------------------------------------------------------------------ */
/*  Draft wizard — criteria steps + review, debounced autosave         */
/* ------------------------------------------------------------------ */

function DraftWizard({ submission }: { submission: SubmissionDetail }) {
  const isTyped = submission.eval_model === "TYPED"
  const [answers, setAnswers] = React.useState<Answers>(() => {
    const initial: Answers = {}
    for (const c of submission.criteria)
      for (const i of c.indicators) initial[i.id] = i.answer ?? emptyAnswer(i.id)
    return initial
  })
  // Criterion-level evals (TYPED only): manual grade + evidence toggle.
  const [evals, setEvals] = React.useState<EvalDrafts>(() => {
    const initial: EvalDrafts = {}
    for (const c of submission.criteria) {
      const e = c.eval
      initial[c.id] = e
        ? {
            rubric_id: e.rubric_id,
            evidence_flag: e.evidence_flag,
            evidence_name: e.evidence_name,
            evidence_type: e.evidence_type,
            evidence_data: e.evidence_data ?? null,
          }
        : emptyEval()
    }
    return initial
  })
  const [step, setStep] = React.useState(0)
  const [direction, setDirection] = React.useState<1 | -1>(1)
  const [saveState, setSaveState] = React.useState<SaveState>("idle")
  const [submitting, setSubmitting] = React.useState(false)

  const answersRef = React.useRef(answers)
  answersRef.current = answers
  const evalsRef = React.useRef(evals)
  evalsRef.current = evals
  const dirtyRef = React.useRef<Set<number>>(new Set())
  const dirtyEvalsRef = React.useRef<Set<number>>(new Set())
  const timerRef = React.useRef<ReturnType<typeof setTimeout> | null>(null)

  const save = useSaveSubmission(submission.id)

  const allIndicators = submission.criteria.flatMap((c) => c.indicators)
  const onReview = step === submission.criteria.length
  const criterion = submission.criteria[step]
  const missingLegacy = missingIndicators(submission.criteria, answers)
  const missingT = isTyped
    ? missingTyped(submission.criteria, answers, evals)
    : { indicatorIds: new Set<number>(), criteriaIds: new Set<number>(), count: 0 }
  const missingCount = isTyped ? missingT.count : missingLegacy.length
  const estimate = isTyped ? null : estimateScore(submission.criteria, answers)
  const answeredCount = allIndicators.filter((i) =>
    isTyped ? typedAnswered(i, answers[i.id]) : answers[i.id]?.rubric_id !== null
  ).length
  const progress = allIndicators.length ? Math.round((answeredCount / allIndicators.length) * 100) : 0

  const flush = React.useCallback(async () => {
    const ids = [...dirtyRef.current]
    const evalIds = [...dirtyEvalsRef.current]
    if (!ids.length && !evalIds.length) return
    const payload = ids.map((indicatorId) => {
      const a = answersRef.current[indicatorId] ?? emptyAnswer(indicatorId)
      return {
        indicator_id: indicatorId,
        rubric_id: a.rubric_id,
        response: a.response ?? "",
        answer_bool: a.answer_bool ?? null,
        answer_number: a.answer_number ?? null,
        attachment_name: a.attachment_name,
        attachment_type: a.attachment_type,
        attachment_data: a.attachment_data ?? null,
      }
    })
    const evalPayload = evalIds.map((criteriaId) => {
      const e = evalsRef.current[criteriaId] ?? emptyEval()
      return {
        criteria_id: criteriaId,
        rubric_id: e.rubric_id,
        evidence_flag: e.evidence_flag,
        evidence_name: e.evidence_name,
        evidence_type: e.evidence_type,
        evidence_data: e.evidence_data,
      }
    })
    ids.forEach((i) => dirtyRef.current.delete(i))
    evalIds.forEach((i) => dirtyEvalsRef.current.delete(i))
    setSaveState("saving")
    try {
      await save.mutateAsync({ action: "save", answers: payload, criteria_evals: evalPayload })
      setSaveState(dirtyRef.current.size || dirtyEvalsRef.current.size ? "dirty" : "saved")
    } catch {
      ids.forEach((i) => dirtyRef.current.add(i))
      evalIds.forEach((i) => dirtyEvalsRef.current.add(i))
      setSaveState("error")
    }
  }, [save])

  const scheduleFlush = React.useCallback(() => {
    if (timerRef.current) clearTimeout(timerRef.current)
    timerRef.current = setTimeout(() => void flush(), AUTOSAVE_MS)
  }, [flush])

  function updateAnswer(indicatorId: number, changes: Partial<SubmissionAnswer>) {
    setAnswers((current) => ({
      ...current,
      [indicatorId]: { ...(current[indicatorId] ?? emptyAnswer(indicatorId)), ...changes },
    }))
    dirtyRef.current.add(indicatorId)
    setSaveState("dirty")
    scheduleFlush()
  }

  function updateEval(criteriaId: number, changes: Partial<EvalDrafts[number]>) {
    setEvals((current) => ({
      ...current,
      [criteriaId]: { ...(current[criteriaId] ?? emptyEval()), ...changes },
    }))
    dirtyEvalsRef.current.add(criteriaId)
    setSaveState("dirty")
    scheduleFlush()
  }

  // Warn before leaving with pending saves; flush on unmount.
  React.useEffect(() => {
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      if (dirtyRef.current.size) e.preventDefault()
    }
    window.addEventListener("beforeunload", onBeforeUnload)
    return () => {
      window.removeEventListener("beforeunload", onBeforeUnload)
      if (timerRef.current) clearTimeout(timerRef.current)
    }
  }, [])

  function go(next: number) {
    setDirection(next > step ? 1 : -1)
    setStep(next)
  }

  async function handleSubmit() {
    if (missingCount) return
    setSubmitting(true)
    try {
      if (timerRef.current) clearTimeout(timerRef.current)
      await flush()
      const res = await save.mutateAsync({ action: "submit", answers: [], criteria_evals: [] })
      if (res.status === "IN_REVIEW") {
        toast.success("Appraisal submitted for review")
      }
    } catch (err) {
      // AppError messages (missing indicators, routing unresolved, no
      // eligible reviewer, not editable) are written for the applicant —
      // show them verbatim.
      toast.error(
        err instanceof ApiError
          ? err.message
          : "Submission failed. Check your connection and try again."
      )
      setSubmitting(false)
    }
  }

  return (
    <div className="max-w-3xl mx-auto space-y-6">
      {/* Returned banner — why the appraisal came back (§16.3) */}
      {submission.status === "RETURNED" && (
        <div className="rounded-lg border border-warning/40 bg-warning/5 px-4 py-3">
          <p className="flex items-center gap-1.5 text-sm font-medium text-warning">
            <Undo2 size={14} />
            Returned by the{" "}
            {submission.latest_return_stage
              ? STAGE_LABEL[submission.latest_return_stage]
              : "reviewer"}
            {submission.review_round && submission.review_round > 0
              ? ` · round ${submission.review_round}`
              : ""}
          </p>
          {submission.latest_return_comment ? (
            <p className="mt-1 text-sm text-muted-foreground">
              “{submission.latest_return_comment}”
            </p>
          ) : null}
          <p className="mt-1 text-xs text-muted-foreground">
            Revise your answers below — resubmitting starts the review chain again.
          </p>
        </div>
      )}

      {/* Header */}
      <div className="flex items-start justify-between gap-4">
        <div>
          <h1 className="register-title text-3xl leading-tight">
            {submission.framework_title}
          </h1>
          <p className="text-sm text-muted-foreground mt-1">
            v{submission.framework_version} · {answeredCount} of {allIndicators.length} answered
          </p>
        </div>
        <AutosaveStatus state={saveState} />
      </div>

      <Progress value={progress} className="h-1.5" />

      {/* Step rail */}
      <ol className="flex flex-wrap items-center gap-1.5">
        {submission.criteria.map((c, i) => {
          const done = isTyped
            ? c.indicators.every((ind) => typedAnswered(ind, answers[ind.id])) &&
              evalComplete(evals[c.id])
            : c.indicators.every((ind) => answers[ind.id]?.rubric_id !== null)
          const active = i === step
          return (
            <li key={c.id}>
              <button
                type="button"
                onClick={() => go(i)}
                className={cn(
                  "flex items-center gap-1.5 rounded-full border px-2.5 py-1 text-[0.6875rem] font-medium transition-colors",
                  active
                    ? "border-stamp bg-stamp/10 text-stamp"
                    : done
                      ? "border-success/40 text-success"
                      : "border-ledger text-muted-foreground hover:text-foreground"
                )}
              >
                {done ? <CheckCircle2 size={11} /> : <span className="tabular-nums">{i + 1}</span>}
                <span className="max-w-36 truncate">{c.title}</span>
              </button>
            </li>
          )
        })}
        <li>
          <button
            type="button"
            onClick={() => go(submission.criteria.length)}
            className={cn(
              "rounded-full border px-2.5 py-1 text-[0.6875rem] font-medium transition-colors",
              onReview ? "border-primary bg-primary/10 text-primary" : "border-ledger text-muted-foreground hover:text-foreground"
            )}
          >
            Review
          </button>
        </li>
      </ol>

      {/* Step content — slides in direction of travel */}
      <AnimatePresence mode="wait" initial={false} custom={direction}>
        <motion.div key={step} {...stepSlide(direction)} className="space-y-5">
          {onReview ? (
            <ReviewStep
              submission={submission}
              answers={answers}
              evals={evals}
              missingLegacy={missingLegacy}
              missingT={missingT}
              isTyped={isTyped}
              estimate={estimate}
              onJumpTo={go}
            />
          ) : (
            criterion && (
              <CriterionStep
                criterion={criterion}
                answers={answers}
                onUpdate={updateAnswer}
                isTyped={isTyped}
                evalDraft={evals[criterion.id] ?? emptyEval()}
                onUpdateEval={updateEval}
              />
            )
          )}
        </motion.div>
      </AnimatePresence>

      {/* Nav */}
      <div className="flex items-center justify-between border-t border-ledger pt-4">
        <Button variant="outline" onClick={() => go(step - 1)} disabled={step === 0}>
          <ChevronLeft size={15} className="mr-1" /> Back
        </Button>
        {onReview ? (
          <Button onClick={() => void handleSubmit()} disabled={submitting || missingCount > 0}>
            {submitting ? "Submitting…" : (
              <>
                <Send size={14} className="mr-1.5" />
                {submission.status === "RETURNED" ? "Resubmit for review" : "Submit for review"}
              </>
            )}
          </Button>
        ) : (
          <Button onClick={() => go(step + 1)}>
            {step === submission.criteria.length - 1 ? "Review" : "Next"}
            <ChevronRight size={15} className="ml-1" />
          </Button>
        )}
      </div>
      {onReview && missingCount > 0 && (
        <p className="flex items-center gap-1.5 text-xs text-warning -mt-2 justify-end">
          <CircleAlert size={12} /> {missingCount} item{missingCount === 1 ? "" : "s"} still
          {isTyped ? " need a response, grade or evidence selection" : " need a rating or attachment"}
        </p>
      )}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  One criterion step — its indicators, rubric ladder, attachments    */
/* ------------------------------------------------------------------ */

function CriterionStep({
  criterion,
  answers,
  onUpdate,
  isTyped,
  evalDraft,
  onUpdateEval,
}: {
  criterion: SubmissionDetail["criteria"][number]
  answers: Answers
  onUpdate: (indicatorId: number, changes: Partial<SubmissionAnswer>) => void
  isTyped: boolean
  evalDraft: EvalDrafts[number]
  onUpdateEval: (criteriaId: number, changes: Partial<EvalDrafts[number]>) => void
}) {
  return (
    <motion.section variants={fadeUp} initial="hidden" animate="show" className="space-y-6">
      <header className="border-b border-ledger pb-4">
        <h2 className="register-title text-2xl leading-tight">{criterion.title}</h2>
        <p className="text-xs text-muted-foreground mt-1">
          {criterion.domain} · {criterion.measure} · weight {Number(criterion.total_weight)}
        </p>
      </header>
      {criterion.indicators.map((indicator) => {
        const answer = answers[indicator.id] ?? emptyAnswer(indicator.id)
        return (
          <div key={indicator.id} className="border-b border-ledger/60 pb-5 space-y-3">
            <div className="flex items-start justify-between gap-3">
              <p className="text-sm font-medium leading-snug">{indicator.question}</p>
              <span className="text-[0.6875rem] tabular-nums text-muted-foreground whitespace-nowrap">
                weight {Number(indicator.weight)}
              </span>
            </div>
            {isTyped ? (
              // TYPED model: input follows the indicator's configured
              // response_type — rubric grading lives at criterion level.
              indicator.response_type === "YES_NO" ? (
                <div className="inline-flex rounded-md border border-ledger overflow-hidden">
                  {([true, false] as const).map((v) => (
                    <button
                      key={String(v)}
                      type="button"
                      onClick={() => onUpdate(indicator.id, { answer_bool: v })}
                      className={cn(
                        "px-4 py-1.5 text-xs font-medium transition-colors",
                        answer.answer_bool === v
                          ? "bg-primary text-primary-foreground"
                          : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                      )}
                    >
                      {v ? "Yes" : "No"}
                    </button>
                  ))}
                </div>
              ) : indicator.response_type === "NUMERIC" ? (
                <input
                  type="number"
                  inputMode="decimal"
                  placeholder="Enter a number"
                  value={answer.answer_number ?? ""}
                  onChange={(e) =>
                    onUpdate(indicator.id, {
                      answer_number: e.target.value === "" ? null : Number(e.target.value),
                    })
                  }
                  className="h-9 w-48 rounded-md border border-ledger bg-paper px-3 text-sm tabular-nums focus:outline-none focus:ring-2 focus:ring-stamp/25"
                />
              ) : (
                <Textarea
                  placeholder="Your response"
                  value={answer.response ?? ""}
                  onChange={(e) => onUpdate(indicator.id, { response: e.target.value })}
                  rows={2}
                  className="text-sm"
                />
              )
            ) : (
              // LEGACY model: per-indicator rubric pick + optional attachment.
              <>
                <RubricLadder
                  rubrics={criterion.rubrics}
                  selectedRubricId={answer.rubric_id}
                  onSelect={(rubric: Rubric) =>
                    onUpdate(indicator.id, { rubric_id: rubric.id, score: rubric.score })
                  }
                />
                <div className="grid gap-3 sm:grid-cols-[1fr_auto] items-end">
                  <Textarea
                    placeholder="Notes or justification (optional)"
                    value={answer.response ?? ""}
                    onChange={(e) => onUpdate(indicator.id, { response: e.target.value })}
                    rows={2}
                    className="text-sm"
                  />
                  <AttachmentField
                    required={indicator.require_attachment}
                    value={{
                      name: answer.attachment_name,
                      type: answer.attachment_type,
                      data: answer.attachment_data ?? null,
                    }}
                    onChange={(v) =>
                      onUpdate(indicator.id, {
                        attachment_name: v.name,
                        attachment_type: v.type,
                        attachment_data: v.data,
                      })
                    }
                  />
                </div>
              </>
            )}
          </div>
        )
      })}

      {isTyped && (
        <>
          {/* Criterion-level grade — the evaluator's manual rubric pick. */}
          <div className="rounded-md border border-ledger bg-card p-4 space-y-3">
            <p className="text-sm font-medium">Overall grade for this criterion</p>
            <RubricLadder
              rubrics={criterion.rubrics}
              selectedRubricId={evalDraft.rubric_id}
              onSelect={(rubric: Rubric) =>
                onUpdateEval(criterion.id, { rubric_id: rubric.id })
              }
            />
          </div>

          {/* Criterion-level evidence — Yes/No toggle; upload optional and
              retained on the row when flipped back to No. */}
          <div className="rounded-md border border-ledger bg-card p-4 space-y-3">
            <div className="flex items-center justify-between gap-3">
              <p className="text-sm font-medium">Evidence available?</p>
              <div className="inline-flex rounded-md border border-ledger overflow-hidden">
                {([true, false] as const).map((v) => (
                  <button
                    key={String(v)}
                    type="button"
                    onClick={() => onUpdateEval(criterion.id, { evidence_flag: v })}
                    className={cn(
                      "px-4 py-1.5 text-xs font-medium transition-colors",
                      evalDraft.evidence_flag === v
                        ? "bg-primary text-primary-foreground"
                        : "text-muted-foreground hover:text-foreground hover:bg-muted/60"
                    )}
                  >
                    {v ? "Yes" : "No"}
                  </button>
                ))}
              </div>
            </div>
            {evalDraft.evidence_flag === true && (
              <AttachmentField
                value={{
                  name: evalDraft.evidence_name,
                  type: evalDraft.evidence_type,
                  data: evalDraft.evidence_data,
                }}
                onChange={(v) =>
                  onUpdateEval(criterion.id, {
                    evidence_name: v.name,
                    evidence_type: v.type,
                    evidence_data: v.data,
                  })
                }
              />
            )}
            {evalDraft.evidence_flag === true && (
              <p className="text-[0.6875rem] text-muted-foreground">Upload is optional.</p>
            )}
          </div>
        </>
      )}
    </motion.section>
  )
}

/* ------------------------------------------------------------------ */
/*  Review step                                                        */
/* ------------------------------------------------------------------ */

function ReviewStep({
  submission,
  answers,
  evals,
  missingLegacy,
  missingT,
  isTyped,
  estimate,
  onJumpTo,
}: {
  submission: SubmissionDetail
  answers: Answers
  evals: EvalDrafts
  missingLegacy: ReturnType<typeof missingIndicators>
  missingT: ReturnType<typeof missingTyped>
  isTyped: boolean
  estimate: number | null
  onJumpTo: (step: number) => void
}) {
  const missingIds = new Set(
    isTyped ? [...missingT.indicatorIds] : missingLegacy.map((i) => i.id)
  )
  const allDone = isTyped ? missingT.count === 0 : missingLegacy.length === 0
  return (
    <section className="space-y-4">
      <header className="border-b border-ledger pb-4">
        <h2 className="register-title text-2xl leading-tight">Review & submit</h2>
        <p className="text-xs text-muted-foreground mt-1">
          {estimate !== null
            ? `Estimated score ${Math.round(estimate)}/100 — final score is calculated on submit.`
            : "Check every indicator below before submitting."}
        </p>
      </header>
      {submission.criteria.map((criterion, ci) => {
        const evalDraft = evals[criterion.id]
        const gradeRubric = isTyped
          ? criterion.rubrics.find((r) => r.id === evalDraft?.rubric_id)
          : null
        return (
          <div key={criterion.id} className="border border-ledger rounded-md">
            <button
              type="button"
              onClick={() => onJumpTo(ci)}
              className="w-full px-4 py-2.5 text-left hover:bg-muted/30 rounded-t-md transition-colors"
            >
              <span className="register-title text-base">{criterion.title}</span>
            </button>
            <ul className="divide-y divide-ledger/60 border-t border-ledger">
              {criterion.indicators.map((indicator) => {
                const answer = answers[indicator.id]
                const rubric = criterion.rubrics.find((r) => r.id === answer?.rubric_id)
                const isMissing = missingIds.has(indicator.id)
                return (
                  <li key={indicator.id} className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span className="text-muted-foreground truncate">{indicator.question}</span>
                    {isMissing ? (
                      <span className="flex items-center gap-1 text-xs text-warning whitespace-nowrap">
                        <CircleAlert size={11} /> Incomplete
                      </span>
                    ) : (
                      <span className="text-xs whitespace-nowrap font-medium">
                        {isTyped ? (
                          typedAnswerLabel(answer)
                        ) : (
                          <>
                            {rubric?.descriptor_name} · {answer?.score}
                            {answer?.attachment_name ? " · attachment" : ""}
                          </>
                        )}
                      </span>
                    )}
                  </li>
                )
              })}
              {isTyped && (
                <>
                  <li className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span className="text-muted-foreground">Overall grade</span>
                    {missingT.criteriaIds.has(criterion.id) && !gradeRubric ? (
                      <span className="flex items-center gap-1 text-xs text-warning whitespace-nowrap">
                        <CircleAlert size={11} /> Not selected
                      </span>
                    ) : (
                      <span className="text-xs font-medium">
                        {gradeRubric ? `${gradeRubric.descriptor_name} · ${gradeRubric.score}` : "—"}
                      </span>
                    )}
                  </li>
                  <li className="flex items-center justify-between gap-3 px-4 py-2 text-sm">
                    <span className="text-muted-foreground">Evidence</span>
                    {evalDraft?.evidence_flag === null || evalDraft?.evidence_flag === undefined ? (
                      <span className="flex items-center gap-1 text-xs text-warning whitespace-nowrap">
                        <CircleAlert size={11} /> Not selected
                      </span>
                    ) : (
                      <span className="text-xs font-medium">
                        {evalDraft.evidence_flag
                          ? `Yes${evalDraft.evidence_name ? ` · ${evalDraft.evidence_name}` : ""}`
                          : "No"}
                      </span>
                    )}
                  </li>
                </>
              )}
            </ul>
          </div>
        )
      })}
      {allDone && (
        <EmptyState title="Everything is answered" help="Submitting is final — you won't be able to edit afterwards." />
      )}
    </section>
  )
}
