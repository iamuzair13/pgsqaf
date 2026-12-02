"use client"

import * as React from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { ArrowLeft, Download, Paperclip } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Skeleton } from "@/components/ui/skeleton"
import { STAGE_LABEL } from "@/types/workflow"
import { fadeUp, stagger } from "@/lib/motion"
import { useReviewDetail } from "./hooks"
import { ApprovalTimeline } from "./ApprovalTimeline"
import { VerdictStamp } from "./VerdictStamp"
import { DecisionPanel } from "./DecisionPanel"
import { levelVar, typedAnswerLabel } from "@/libraries/components/faculty/scoring"
import { ErrorState, RetryButton } from "@/libraries/components/faculty/states"
import type { ReviewCriterion } from "./api"

function formatDate(value: string | null) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function kb(bytes: number | null) {
  if (!bytes) return ""
  return ` · ~${Math.max(1, Math.round(bytes / 1024))} KB`
}

/* ------------------------------------------------------------------ */
/*  ReviewDetail — the open docket file                                */
/* ------------------------------------------------------------------ */

export function ReviewDetail({ submissionId }: { submissionId: number }) {
  const { data, isLoading, isError, error, refetch } = useReviewDetail(submissionId)

  if (isLoading) {
    return (
      <div className="space-y-5 py-4">
        <Skeleton className="h-24 w-full" />
        <Skeleton className="h-40 w-full" />
        <Skeleton className="h-64 w-full" />
      </div>
    )
  }

  if (isError || !data) {
    return (
      <ErrorState
        title="Unable to load this appraisal"
        help={error instanceof Error ? error.message : undefined}
        action={
          <div className="flex gap-2">
            <RetryButton onClick={() => void refetch()} />
            <Button variant="outline" size="sm" nativeButton={false} render={<Link href="/reviews" />}>
              Back to inbox
            </Button>
          </div>
        }
      />
    )
  }

  return <Dossier data={data} />
}

/* ------------------------------------------------------------------ */
/*  Dossier — the file laid open on the desk                           */
/* ------------------------------------------------------------------ */

function Dossier({ data }: { data: import("./api").ReviewDetail }) {
  const isTyped = data.eval_model === "TYPED"
  const scoreByCriteria = new Map(
    (data.scores?.perCriterion ?? []).map((p) => [p.criteria_id, p])
  )

  // Contents index — which schedule is currently under the reader's eye.
  const [activeSchedule, setActiveSchedule] = React.useState(0)
  React.useEffect(() => {
    const els = data.criteria
      .map((_, i) => document.getElementById(`schedule-${i + 1}`))
      .filter((el): el is HTMLElement => el !== null)
    if (!els.length) return
    const observer = new IntersectionObserver(
      (entries) => {
        for (const entry of entries) {
          if (entry.isIntersecting) setActiveSchedule(els.indexOf(entry.target as HTMLElement))
        }
      },
      // The "reading zone": top fifth of the viewport to mid-page.
      { rootMargin: "-15% 0px -75% 0px" }
    )
    for (const el of els) observer.observe(el)
    return () => observer.disconnect()
  }, [data.criteria])

  const jumpTo = (index: number) =>
    document
      .getElementById(`schedule-${index + 1}`)
      ?.scrollIntoView({ behavior: "smooth", block: "start" })

  const markFor = (criterionId: number, index: number) => {
    const criterion = data.criteria[index]
    if (isTyped) {
      const grade = criterion.eval?.rubric_id
        ? criterion.rubrics.find((r) => Number(r.id) === criterion.eval?.rubric_id)
        : null
      return grade ? `${grade.score}` : "—"
    }
    const score = scoreByCriteria.get(criterionId)
    return score && score.max_score > 0 ? `${Math.round(score.normalized * 100)}%` : "—"
  }

  const particulars: [string, string][] = [
    ["Employee no.", data.applicant.registration_no || "—"],
    ["Email", data.applicant.email || "—"],
    ["Department", data.applicant.department || "—"],
    ["Faculty", data.applicant.faculty || "—"],
    ...(data.applicant.program ? [["Program", data.applicant.program] as [string, string]] : []),
    ["Instrument", `${data.framework.title} · v${data.framework.version}`],
    ["Filed", formatDate(data.submitted_at)],
    ...(data.total_score !== null
      ? [["Appraisal score", `${Math.round(data.total_score)}/100`] as [string, string]]
      : []),
  ]

  return (
    <motion.div variants={stagger(0.05)} initial="hidden" animate="show" className="space-y-6">
      <motion.div variants={fadeUp}>
        <Link
          href="/reviews"
          className="inline-flex items-center gap-1.5 text-xs text-muted-foreground transition-colors hover:text-foreground"
        >
          <ArrowLeft size={13} /> Back to inbox
        </Link>
      </motion.div>

      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Docket cover — serial, applicant, the stamp */}
        <motion.header variants={fadeUp} className="border-b border-ledger pb-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <p className="font-mono text-[0.6875rem] tracking-wide text-muted-foreground">
                File no. {String(data.id).padStart(4, "0")}
                {data.review_round > 1 ? ` · round ${data.review_round}` : ""}
              </p>
              <h1 className="register-title mt-1.5 text-3xl leading-tight sm:text-4xl">
                {data.applicant.name}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {data.framework.title} · version {data.framework.version} · filed{" "}
                {formatDate(data.submitted_at)}
              </p>
            </div>
            <VerdictStamp status={data.status} stage={data.current_stage} />
          </div>
        </motion.header>

        {/* Minute sheet + contents — the routing record and the index,
            clipped to the cover (rail) */}
        <motion.aside
          variants={fadeUp}
          className="min-w-0 space-y-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2 lg:self-start"
        >
          <div>
            <h2 className="register-title mb-3 text-base">Minute sheet</h2>
            <ApprovalTimeline
              variant="minute"
              status={data.status}
              currentStage={data.current_stage}
              reviews={data.reviews}
              submittedAt={data.submitted_at}
            />
          </div>

          {data.criteria.length > 0 && (
            <nav aria-label="Contents">
              <h2 className="register-title mb-2 text-base">Contents</h2>
              <ol className="border-t border-ledger">
                {data.criteria.map((criterion, i) => (
                  <li key={criterion.id}>
                    <button
                      type="button"
                      onClick={() => jumpTo(i)}
                      aria-current={activeSchedule === i ? "true" : undefined}
                      className={cn(
                        "flex w-full items-baseline gap-2.5 border-b border-ledger/60 py-2 text-left transition-colors",
                        activeSchedule === i
                          ? "text-foreground"
                          : "text-muted-foreground hover:text-foreground"
                      )}
                    >
                      <span
                        className={cn(
                          "font-mono text-[0.6875rem] tabular-nums",
                          activeSchedule === i ? "font-bold text-stamp" : "text-muted-foreground/60"
                        )}
                      >
                        {String(i + 1).padStart(2, "0")}
                      </span>
                      <span className="min-w-0 flex-1 truncate text-xs font-medium">
                        {criterion.title}
                      </span>
                      <span className="shrink-0 text-[0.625rem] tabular-nums text-muted-foreground">
                        {markFor(Number(criterion.id), i)}
                      </span>
                    </button>
                  </li>
                ))}
              </ol>
            </nav>
          )}
        </motion.aside>

        {/* File contents — particulars, then the appraisal itself */}
        <motion.div variants={fadeUp} className="min-w-0 space-y-8 lg:col-start-1 lg:row-start-2">
          {/* Particulars — the ruled box at the head of the form */}
          <section aria-labelledby="particulars-heading">
            <h2 id="particulars-heading" className="sr-only">
              Applicant particulars
            </h2>
            <dl className="grid border-t border-ledger sm:grid-cols-2 sm:gap-x-8">
              {particulars.map(([label, value]) => (
                <div
                  key={label}
                  className="flex items-baseline justify-between gap-4 border-b border-ledger/60 py-2"
                >
                  <dt className="shrink-0 text-[0.6875rem] text-muted-foreground">{label}</dt>
                  <dd className="min-w-0 truncate text-right text-xs font-medium">{value}</dd>
                </div>
              ))}
            </dl>
          </section>

          {/* Schedules — one numbered part per criterion */}
          {data.criteria.map((criterion, i) => (
            <ScheduleSection
              key={criterion.id}
              index={i}
              criterion={criterion}
              isTyped={isTyped}
              score={scoreByCriteria.get(Number(criterion.id))}
              submissionId={data.id}
            />
          ))}
          {/* End of file marker */}
          <p className="text-center font-mono text-[0.625rem] tracking-[0.2em] text-muted-foreground/50">
            — END OF FILE —
          </p>
        </motion.div>

        {/* The desk's stamp pad — pinned while the file is under your hand */}
        {data.can_decide && data.current_stage && (
          <motion.div variants={fadeUp} className="sticky bottom-4 z-10 lg:col-span-2">
            <div className="shadow-xl">
              <DecisionPanel submissionId={data.id} stage={data.current_stage} />
            </div>
          </motion.div>
        )}
      </div>

      {!data.can_decide && data.status === "IN_REVIEW" && (
        <p className="text-center text-xs text-muted-foreground">
          This file is on the{" "}
          {data.current_stage ? STAGE_LABEL[data.current_stage] : "next"} desk — nothing for you to
          record.
        </p>
      )}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/*  Schedule — one criterion of the instrument, marks in the margin    */
/* ------------------------------------------------------------------ */

function ScheduleSection({
  index,
  criterion,
  isTyped,
  score,
  submissionId,
}: {
  index: number
  criterion: ReviewCriterion
  isTyped: boolean
  score: { criteria_id: number; average: number; normalized: number; max_score: number } | undefined
  submissionId: number
}) {
  const grade = criterion.eval?.rubric_id
    ? criterion.rubrics.find((r) => Number(r.id) === criterion.eval?.rubric_id)
    : null

  return (
    <section
      id={`schedule-${index + 1}`}
      className="space-y-4 scroll-mt-6 border-b border-ledger pb-6 last:border-b-0"
    >
      <div className="flex items-baseline gap-3">
        <span className="font-mono text-xs tabular-nums text-stamp" aria-hidden="true">
          {String(index + 1).padStart(2, "0")}
        </span>
        <h2 className="register-title min-w-0 flex-1 text-lg leading-snug">{criterion.title}</h2>
        {isTyped
          ? grade && (
              <p
                className="shrink-0 text-xs font-medium tabular-nums"
                style={{ color: levelVar(grade.descriptor_name) }}
              >
                {grade.descriptor_name} · {grade.score}
              </p>
            )
          : score &&
            score.max_score > 0 && (
              <p className="shrink-0 text-xs tabular-nums text-muted-foreground">
                {score.average.toFixed(1)}/{score.max_score} ·{" "}
                {Math.round(score.normalized * 100)}%
              </p>
            )}
      </div>

      <ul className="divide-y divide-ledger/60 border-y border-ledger">
        {criterion.indicators.map((indicator) => {
          const answer = indicator.answer
          const rubric = criterion.rubrics.find((r) => Number(r.id) === answer?.rubric_id)
          return (
            <li key={indicator.id} className="space-y-2 py-3">
              <p className="text-sm font-medium leading-snug">{indicator.question}</p>
              {answer ? (
                <div className="space-y-1.5">
                  {isTyped ? (
                    <p className="text-xs font-medium">
                      {typedAnswerLabel({
                        response: answer.response,
                        answer_bool: answer.answer_bool ?? null,
                        answer_number: answer.answer_number ?? null,
                      })}
                    </p>
                  ) : (
                    <p className="text-xs">
                      <span
                        className="font-medium"
                        style={{ color: rubric ? levelVar(rubric.descriptor_name) : undefined }}
                      >
                        {rubric?.descriptor_name ?? "Rated"}
                      </span>
                      <span className="text-muted-foreground">
                        {" "}
                        · {answer.score} point{Number(answer.score) === 1 ? "" : "s"}
                      </span>
                    </p>
                  )}
                  {answer.response && !isTyped ? (
                    <p className="text-xs leading-relaxed text-muted-foreground">
                      “{answer.response}”
                    </p>
                  ) : null}
                  {answer.attachment && answer.answer_id !== null && (
                    <a
                      href={`/api/reviews/${submissionId}/attachments/${answer.answer_id}`}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={cn(
                        "inline-flex items-center gap-1.5 rounded-md border border-ledger/60 px-2 py-1",
                        "text-[0.6875rem] font-medium text-foreground transition-colors hover:bg-muted"
                      )}
                    >
                      <Paperclip size={11} />
                      {answer.attachment.name}
                      {kb(answer.attachment.approx_size)}
                      <Download size={11} className="text-muted-foreground" />
                    </a>
                  )}
                  {!isTyped && indicator.require_attachment && !answer.attachment && (
                    <p className="text-[0.6875rem] text-warning">Required attachment missing</p>
                  )}
                </div>
              ) : (
                <p className="text-xs text-muted-foreground">No answer recorded</p>
              )}
            </li>
          )
        })}
      </ul>

      {isTyped && (
        <p className="text-xs text-muted-foreground">
          Evidence:{" "}
          <span className="font-medium text-foreground">
            {criterion.eval?.evidence_flag
              ? `Yes${criterion.eval.evidence?.name ? ` · ${criterion.eval.evidence.name}` : ""}`
              : criterion.eval?.evidence_flag === false
                ? "No"
                : "—"}
          </span>
        </p>
      )}
      {!isTyped && score && score.max_score > 0 && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <div
            className="h-full rounded-full bg-accent"
            style={{ width: `${Math.round(score.normalized * 100)}%` }}
          />
        </div>
      )}
    </section>
  )
}
