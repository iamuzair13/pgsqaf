"use client"

import { cn } from "@/lib/utils"
import {
  submissionStatusLabel,
  type ReviewStage,
  type SubmissionStatus,
} from "@/types/workflow"

/**
 * Status/stage pill — one component for the whole status model (§16.2).
 * Colors come from tokens; the dot carries the semantic color, the label
 * is always text (color is never the only signal).
 */
const TONE: Record<string, { dot: string; text: string }> = {
  draft: { dot: "bg-muted-foreground/60", text: "text-muted-foreground" },
  returned: { dot: "bg-warning", text: "text-warning" },
  review: { dot: "bg-accent", text: "text-accent" },
  approved: { dot: "bg-success", text: "text-success" },
  submitted: { dot: "bg-accent", text: "text-accent" },
}

function toneFor(status: SubmissionStatus): string {
  switch (status) {
    case "DRAFT":
      return "draft"
    case "RETURNED":
      return "returned"
    case "IN_REVIEW":
      return "review"
    case "APPROVED":
      return "approved"
    default:
      return "submitted"
  }
}

export function StageBadge({
  status,
  stage,
  className,
}: {
  status: SubmissionStatus
  stage?: ReviewStage | null
  className?: string
}) {
  const tone = TONE[toneFor(status)]
  return (
    <span
      className={cn(
        "inline-flex items-center gap-1.5 whitespace-nowrap rounded-full border border-ledger/60 bg-card px-2.5 py-1 text-[0.6875rem] font-medium",
        tone.text,
        className
      )}
    >
      <span className={cn("h-1.5 w-1.5 rounded-full", tone.dot)} />
      {submissionStatusLabel(status, stage ?? null)}
    </span>
  )
}
