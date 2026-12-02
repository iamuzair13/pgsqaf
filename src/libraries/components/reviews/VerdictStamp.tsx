"use client"

import { motion } from "framer-motion"
import { cn } from "@/lib/utils"
import { ease } from "@/lib/motion"
import { STAGE_LABEL, type ReviewStage, type SubmissionStatus } from "@/types/workflow"

/**
 * The mark every file earns on a desk — a rotated, double-ringed rubber
 * stamp in the docket's cover corner. One shared component so the stamp
 * looks identical wherever a file's status is shown (§16.2).
 */
export function VerdictStamp({
  status,
  stage,
  className,
}: {
  status: SubmissionStatus
  stage: ReviewStage | null
  className?: string
}) {
  const label =
    (status === "IN_REVIEW" || status === "SUBMITTED") && stage
      ? `With ${STAGE_LABEL[stage]}`
      : status === "APPROVED"
        ? "Approved"
        : status === "RETURNED"
          ? "Returned"
          : "Filed"

  const tone =
    status === "APPROVED"
      ? "border-success/70 text-success"
      : status === "RETURNED"
        ? "border-maroon/80 text-maroon"
        : "border-stamp/70 text-stamp"

  return (
    <motion.div
      initial={{ opacity: 0, scale: 1.35, rotate: -12 }}
      animate={{ opacity: 1, scale: 1, rotate: -4 }}
      transition={{ delay: 0.3, duration: 0.28, ease }}
      className={cn("shrink-0 select-none", className)}
      role="status"
      aria-label={`Status: ${label}`}
    >
      <div
        aria-hidden="true"
        className={cn(
          "border-[3px] px-4 py-1.5 outline outline-1 outline-offset-[3px] sm:px-5 sm:py-2",
          tone
        )}
      >
        <p className="whitespace-nowrap font-mono text-sm font-bold uppercase tracking-[0.18em] sm:text-base">
          {label}
        </p>
      </div>
    </motion.div>
  )
}
