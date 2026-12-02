"use client"

import * as React from "react"
import { CheckCircle2, Circle, CircleDashed, Undo2 } from "lucide-react"
import { cn } from "@/lib/utils"
import {
  DECISION_LABEL,
  REVIEW_STAGES,
  STAGE_LABEL,
  type ReviewStage,
  type SubmissionReview,
  type SubmissionStatus,
} from "@/types/workflow"

type NodeState = "completed" | "current" | "pending" | "skipped" | "returned"

function formatWhen(value: string | null) {
  if (!value) return ""
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
    hour: "2-digit",
    minute: "2-digit",
  })
}

/* ------------------------------------------------------------------ */
/*  Node states from the latest round                                  */
/* ------------------------------------------------------------------ */

function stageState(
  stage: ReviewStage,
  status: SubmissionStatus,
  currentStage: ReviewStage | null,
  roundReviews: SubmissionReview[]
): NodeState {
  const mine = roundReviews.find((r) => r.stage === stage)
  if (mine?.decision === "SKIPPED") return "skipped"
  if (mine?.decision === "APPROVED") return "completed"
  if (mine?.decision === "RETURNED") return "returned"
  if (status === "APPROVED") return "completed"
  if (status === "IN_REVIEW" && currentStage === stage) return "current"
  // IN_REVIEW at a later stage means this one was cleared without a row.
  if (
    status === "IN_REVIEW" &&
    currentStage &&
    REVIEW_STAGES.indexOf(stage) < REVIEW_STAGES.indexOf(currentStage)
  )
    return "completed"
  return "pending"
}

/* ------------------------------------------------------------------ */
/*  ApprovalTimeline — the signature component of the workflow (§16.2) */
/* ------------------------------------------------------------------ */

export function ApprovalTimeline({
  status,
  currentStage,
  reviews,
  submittedAt,
  className,
  variant = "steps",
}: {
  status: SubmissionStatus
  currentStage: ReviewStage | null
  reviews: SubmissionReview[]
  submittedAt?: string | null
  className?: string
  /** "minute" renders the routing record as ruled ledger rows (docket rail). */
  variant?: "steps" | "minute"
}) {
  const latestRound = reviews.length
    ? Math.max(...reviews.map((r) => r.review_round))
    : 0
  const roundReviews = reviews.filter((r) => r.review_round === latestRound)
  const earlierRounds = reviews.filter((r) => r.review_round < latestRound)

  const supervisorState: NodeState =
    status === "DRAFT"
      ? "current"
      : status === "RETURNED"
        ? "returned"
        : "completed"

  const nodes: { key: string; label: string; state: NodeState; review?: SubmissionReview }[] = [
    {
      key: "supervisor",
      label: "Supervisor",
      state: supervisorState,
      review: undefined,
    },
    ...REVIEW_STAGES.map((stage) => ({
      key: stage,
      label: STAGE_LABEL[stage],
      state: stageState(stage, status, currentStage, roundReviews),
      review: roundReviews.find((r) => r.stage === stage),
    })),
  ]

  const minuteFor = (node: (typeof nodes)[number]): string => {
    if (node.state === "current")
      return status === "IN_REVIEW" ? "Waiting for decision" : "In progress"
    if (node.state === "skipped") return "Not required — the applicant holds this role"
    if (node.state === "returned") return "Returned for revision"
    if (node.state === "pending") return "Pending"
    // completed
    if (node.key === "supervisor") return "Filed"
    if (node.review)
      return [
        DECISION_LABEL[node.review.decision],
        node.review.reviewer_name,
      ]
        .filter(Boolean)
        .join(" — ")
    return "Cleared"
  }

  const whenFor = (node: (typeof nodes)[number]): string => {
    if (node.key === "supervisor") return formatWhen(submittedAt ?? null)
    return formatWhen(node.review?.decided_at ?? null)
  }

  if (variant === "minute") {
    return (
      <div className={cn("space-y-4", className)}>
        <ol className="border-t border-ledger">
          {nodes.map((node) => (
            <li
              key={node.key}
              className={cn(
                "flex gap-2.5 border-b border-ledger/60 py-2.5",
                node.state === "pending" && "opacity-60"
              )}
            >
              <NodeIcon state={node.state} />
              <div className="min-w-0 flex-1">
                <div className="flex items-baseline justify-between gap-2">
                  <p
                    className={cn(
                      "text-xs font-medium",
                      node.state === "returned" && "text-warning",
                      (node.state === "pending" || node.state === "skipped") &&
                        "text-muted-foreground"
                    )}
                  >
                    {node.label}
                  </p>
                  <span className="shrink-0 text-[0.625rem] tabular-nums text-muted-foreground">
                    {whenFor(node) || "—"}
                  </span>
                </div>
                <p
                  className={cn(
                    "mt-0.5 text-[0.6875rem]",
                    node.state === "completed" && node.review?.decision === "APPROVED"
                      ? "text-success"
                      : node.state === "current"
                        ? "text-accent"
                        : "text-muted-foreground"
                  )}
                >
                  {minuteFor(node)}
                </p>
                {node.review?.comment && (
                  <p className="mt-1 text-[0.6875rem] leading-relaxed text-muted-foreground">
                    “{node.review.comment}”
                  </p>
                )}
              </div>
            </li>
          ))}
        </ol>

        {earlierRounds.length > 0 && (
          <details className="rounded-lg border border-ledger/60 px-3 py-2">
            <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
              Earlier rounds ({new Set(earlierRounds.map((r) => r.review_round)).size})
            </summary>
            <ul className="mt-2 space-y-1.5">
              {earlierRounds.map((r) => (
                <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                  <span className="text-muted-foreground">Round {r.review_round}</span>
                  <span className="font-medium">{STAGE_LABEL[r.stage]}</span>
                  <span
                    className={cn(
                      r.decision === "APPROVED" && "text-success",
                      r.decision === "RETURNED" && "text-warning",
                      r.decision === "SKIPPED" && "text-muted-foreground"
                    )}
                  >
                    {DECISION_LABEL[r.decision]}
                  </span>
                  {r.comment && (
                    <span className="basis-full text-muted-foreground">“{r.comment}”</span>
                  )}
                </li>
              ))}
            </ul>
          </details>
        )}
      </div>
    )
  }

  return (
    <div className={cn("space-y-4", className)}>
      {/* Stepper */}
      <ol className="flex flex-wrap items-start gap-y-3">
        {nodes.map((node, i) => (
          <li key={node.key} className="flex items-center">
            {i > 0 && <span className="mx-1.5 h-px w-6 bg-border sm:w-8" aria-hidden="true" />}
            <div className="flex items-center gap-2">
              <NodeIcon state={node.state} />
              <div className="leading-tight">
                <p
                  className={cn(
                    "text-xs font-medium",
                    node.state === "current" && "text-foreground",
                    node.state === "pending" && "text-muted-foreground",
                    node.state === "skipped" && "text-muted-foreground",
                    node.state === "completed" && "text-foreground",
                    node.state === "returned" && "text-warning"
                  )}
                >
                  {node.label}
                </p>
                <p className="text-[0.625rem] text-muted-foreground">
                  {node.state === "current" && status === "IN_REVIEW" && "Waiting for decision"}
                  {node.state === "current" && status !== "IN_REVIEW" && "In progress"}
                  {node.state === "skipped" && "Not required"}
                  {node.state === "returned" && "Returned for revision"}
                  {node.state === "completed" && node.key === "supervisor" && submittedAt
                    ? `Submitted ${formatWhen(submittedAt)}`
                    : node.state === "completed" && node.review
                      ? formatWhen(node.review.decided_at)
                      : node.state === "completed" && "Done"}
                  {node.state === "pending" && "Pending"}
                </p>
              </div>
            </div>
          </li>
        ))}
      </ol>

      {/* Decisions in the current round (comments + reviewer names) */}
      {roundReviews.some((r) => r.decision !== "SKIPPED" || r.reason) && (
        <ul className="space-y-2">
          {roundReviews.map((r) => (
            <li
              key={r.id}
              className="rounded-lg border border-ledger/60 bg-card px-3.5 py-2.5 text-sm"
            >
              <div className="flex flex-wrap items-center gap-x-2 gap-y-0.5">
                <span className="font-medium">{STAGE_LABEL[r.stage]}</span>
                <span
                  className={cn(
                    "text-xs font-medium",
                    r.decision === "APPROVED" && "text-success",
                    r.decision === "RETURNED" && "text-warning",
                    r.decision === "SKIPPED" && "text-muted-foreground"
                  )}
                >
                  {r.decision === "SKIPPED"
                    ? "Not required — the applicant holds this role"
                    : DECISION_LABEL[r.decision]}
                </span>
                {r.reviewer_name && r.decision !== "SKIPPED" && (
                  <span className="text-xs text-muted-foreground">· {r.reviewer_name}</span>
                )}
                <span className="ml-auto text-[0.6875rem] tabular-nums text-muted-foreground">
                  {formatWhen(r.decided_at)}
                </span>
              </div>
              {r.comment && (
                <p className="mt-1.5 text-xs leading-relaxed text-muted-foreground">
                  “{r.comment}”
                </p>
              )}
            </li>
          ))}
        </ul>
      )}

      {/* Earlier rounds as collapsed history */}
      {earlierRounds.length > 0 && (
        <details className="rounded-lg border border-ledger/60 px-3.5 py-2.5">
          <summary className="cursor-pointer text-xs font-medium text-muted-foreground">
            Earlier rounds ({new Set(earlierRounds.map((r) => r.review_round)).size})
          </summary>
          <ul className="mt-2 space-y-1.5">
            {earlierRounds.map((r) => (
              <li key={r.id} className="flex flex-wrap items-baseline gap-x-2 text-xs">
                <span className="text-muted-foreground">Round {r.review_round}</span>
                <span className="font-medium">{STAGE_LABEL[r.stage]}</span>
                <span
                  className={cn(
                    r.decision === "APPROVED" && "text-success",
                    r.decision === "RETURNED" && "text-warning",
                    r.decision === "SKIPPED" && "text-muted-foreground"
                  )}
                >
                  {DECISION_LABEL[r.decision]}
                </span>
                {r.comment && (
                  <span className="basis-full text-muted-foreground">“{r.comment}”</span>
                )}
              </li>
            ))}
          </ul>
        </details>
      )}
    </div>
  )
}

function NodeIcon({ state }: { state: NodeState }) {
  switch (state) {
    case "completed":
      return <CheckCircle2 size={16} className="text-success" />
    case "current":
      return <CircleDashed size={16} className="text-accent" />
    case "returned":
      return <Undo2 size={16} className="text-warning" />
    case "skipped":
      return <Circle size={16} className="text-muted-foreground/50" />
    default:
      return <Circle size={16} className="text-muted-foreground/40" />
  }
}
