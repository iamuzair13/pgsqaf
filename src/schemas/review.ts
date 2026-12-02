import { z } from "zod"
import { REVIEW_STAGES } from "@/types/workflow"

export const reviewStageSchema = z.enum(REVIEW_STAGES)

/**
 * Approve: comment optional. Return: comment required (≥ 10 chars) — the
 * same rule is enforced by a DB CHECK on submission_reviews.
 */
export const reviewDecisionSchema = z.discriminatedUnion("decision", [
  z.object({
    stage: reviewStageSchema,
    decision: z.literal("APPROVED"),
    comment: z.string().trim().max(2000).optional(),
  }),
  z.object({
    stage: reviewStageSchema,
    decision: z.literal("RETURNED"),
    comment: z.string().trim().min(10, "Explain what needs to change").max(2000),
  }),
])

export const reviewInboxQuerySchema = z.object({
  tab: z.enum(["pending", "decided"]).default("pending"),
  stage: reviewStageSchema.optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

export type ReviewDecisionInput = z.infer<typeof reviewDecisionSchema>
export type ReviewInboxQuery = z.infer<typeof reviewInboxQuerySchema>
