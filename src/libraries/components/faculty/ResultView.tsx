"use client"

import * as React from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import type { SubmissionDetail } from "@/types"
import { Button } from "@/components/ui/button"
import { ScoreRing } from "./ScoreRing"
import { breakdown, levelVar, levelVarForTotal, typedAnswerLabel } from "./scoring"
import { ApprovalTimeline } from "@/libraries/components/reviews/ApprovalTimeline"
import { VerdictStamp } from "@/libraries/components/reviews/VerdictStamp"
import { fadeUp, stagger } from "@/lib/motion"

function formatDate(value: string | null | undefined) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

/**
 * The applicant's copy of the file — same docket the desks see: stamped
 * cover, minute sheet showing where it sits, and the appraisal as filed.
 * The score ring remains the one big moment (§16.2, LEGACY only).
 */
export function ResultView({ submission }: { submission: SubmissionDetail }) {
  const answers = React.useMemo(() => {
    const map: Record<number, NonNullable<(typeof submission.criteria)[number]["indicators"][number]["answer"]>> = {}
    for (const c of submission.criteria)
      for (const i of c.indicators) if (i.answer) map[i.id] = i.answer
    return map
  }, [submission])

  const isTyped = submission.eval_model === "TYPED"
  // LEGACY only — TYPED submissions carry a manual per-criterion grade,
  // not a computed total.
  const rows = isTyped ? [] : breakdown(submission.criteria, answers)
  const total = submission.total_score ?? 0

  const particulars: [string, string][] = [
    ["Employee no.", submission.registration_no || "—"],
    ["Email", submission.applicant_email || "—"],
    ["Department", submission.department || "—"],
    ["Faculty", submission.faculty || "—"],
    ...(submission.program ? [["Program", submission.program] as [string, string]] : []),
    ["Instrument", `${submission.framework_title} · v${submission.framework_version}`],
    ["Filed", formatDate(submission.submitted_at)],
    ...(submission.status === "APPROVED" && submission.approved_at
      ? [["Approved", formatDate(submission.approved_at)] as [string, string]]
      : []),
  ]

  return (
    <motion.div variants={stagger(0.05)} initial="hidden" animate="show">
      <div className="grid gap-x-12 gap-y-8 lg:grid-cols-[minmax(0,1fr)_17rem]">
        {/* Docket cover — serial, instrument, the stamp */}
        <motion.header variants={fadeUp} className="border-b border-ledger pb-6 lg:col-span-2">
          <div className="flex flex-wrap items-start justify-between gap-x-6 gap-y-4">
            <div className="min-w-0">
              <p className="font-mono text-[0.6875rem] tracking-wide text-muted-foreground">
                File no. {String(submission.id).padStart(4, "0")}
                {submission.review_round && submission.review_round > 1
                  ? ` · round ${submission.review_round}`
                  : ""}
              </p>
              <h1 className="register-title mt-1.5 text-3xl leading-tight sm:text-4xl">
                {submission.framework_title}
              </h1>
              <p className="mt-1 text-sm text-muted-foreground">
                {submission.applicant_name} · version {submission.framework_version} · filed{" "}
                {formatDate(submission.submitted_at)}
              </p>
            </div>
            <VerdictStamp status={submission.status} stage={submission.current_stage ?? null} />
          </div>
        </motion.header>

        {/* Rail — minute sheet, then the mark awarded */}
        <motion.aside
          variants={fadeUp}
          className="min-w-0 space-y-6 lg:sticky lg:top-6 lg:col-start-2 lg:row-start-2 lg:self-start"
        >
          <div>
            <h2 className="register-title mb-3 text-base">Minute sheet</h2>
            <ApprovalTimeline
              variant="minute"
              status={submission.status}
              currentStage={submission.current_stage ?? null}
              reviews={submission.reviews ?? []}
              submittedAt={submission.submitted_at}
            />
          </div>

          {!isTyped && (
            <div className="border-t border-ledger pt-4">
              <h2 className="register-title mb-3 text-base">Mark awarded</h2>
              <ScoreRing value={total} size={128} label="Appraisal mark" />
            </div>
          )}
        </motion.aside>

        {/* File contents — particulars, then the appraisal as filed */}
        <motion.div variants={fadeUp} className="min-w-0 space-y-8 lg:col-start-1 lg:row-start-2">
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

          {submission.criteria.map((criterion, i) => (
            <FiledSchedule
              key={criterion.id}
              index={i}
              criterion={criterion}
              isTyped={isTyped}
              row={rows.find((r) => r.criteria_id === criterion.id)}
            />
          ))}
          <p className="text-center font-mono text-[0.625rem] tracking-[0.2em] text-muted-foreground/50">
            — END OF FILE —
          </p>
        </motion.div>
      </div>

      <div className="mt-8 flex justify-center">
        <Button variant="outline" nativeButton={false} render={<Link href="/profile" />}>
          Back to profile
        </Button>
      </div>
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/*  FiledSchedule — one criterion exactly as it was filed              */
/* ------------------------------------------------------------------ */

function FiledSchedule({
  index,
  criterion,
  isTyped,
  row,
}: {
  index: number
  criterion: SubmissionDetail["criteria"][number]
  isTyped: boolean
  row: { average: number; normalized: number; max_score: number } | undefined
}) {
  const grade = criterion.eval?.rubric_id
    ? criterion.rubrics.find((r) => r.id === criterion.eval?.rubric_id)
    : null
  const pct = row ? Math.round(row.normalized * 100) : 0
  const color = isTyped ? levelVar(grade?.descriptor_name) : levelVarForTotal(pct)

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
        {isTyped ? (
          <p className="shrink-0 text-xs font-medium tabular-nums" style={{ color }}>
            {grade ? `${grade.descriptor_name} · ${grade.score}` : "Not graded"}
          </p>
        ) : (
          row && (
            <p className="shrink-0 text-xs tabular-nums font-medium" style={{ color }}>
              {row.average.toFixed(1)}/{row.max_score} · {pct}%
            </p>
          )
        )}
      </div>

      {isTyped && (
        <ul className="divide-y divide-ledger/60 border-y border-ledger">
          {criterion.indicators.map((ind) => (
            <li key={ind.id} className="flex items-baseline justify-between gap-3 py-2 text-xs">
              <span className="min-w-0 text-muted-foreground">{ind.question}</span>
              <span className="shrink-0 whitespace-nowrap font-medium">
                {typedAnswerLabel(ind.answer)}
              </span>
            </li>
          ))}
          <li className="flex items-baseline justify-between gap-3 py-2 text-xs">
            <span className="text-muted-foreground">Evidence</span>
            <span className="font-medium">
              {criterion.eval?.evidence_flag
                ? criterion.eval.evidence_name
                  ? `Yes · ${criterion.eval.evidence_name}`
                  : "Yes"
                : criterion.eval?.evidence_flag === false
                  ? "No"
                  : "—"}
            </span>
          </li>
        </ul>
      )}

      {!isTyped && row && (
        <div className="h-1.5 overflow-hidden rounded-full bg-muted">
          <motion.div
            className="h-full rounded-full"
            style={{ background: color }}
            initial={{ width: 0 }}
            animate={{ width: `${pct}%` }}
            transition={{ duration: 0.6, ease: [0.22, 1, 0.36, 1] }}
          />
        </div>
      )}
    </section>
  )
}
