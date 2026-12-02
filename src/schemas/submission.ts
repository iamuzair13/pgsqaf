import { z } from "zod"
import { REVIEW_STAGES } from "@/types/workflow"

export const createSubmissionSchema = z.object({
  framework_id: z.coerce.number().int().positive(),
})

export const answerInputSchema = z.object({
  indicator_id: z.coerce.number().int().positive(),
  rubric_id: z.coerce.number().int().positive().nullable().optional(),
  score: z.coerce.number().int().nullable().optional(),
  response: z.string().default(""),
  answer_bool: z.boolean().nullable().optional(),
  answer_number: z.coerce.number().nullable().optional(),
  attachment_name: z.string().nullable().optional(),
  attachment_type: z.string().nullable().optional(),
  attachment_data: z.string().nullable().optional(),
})

/**
 * Criterion-level evaluation (TYPED model): manual rubric grade pick +
 * evidence Yes/No toggle with optional upload. score is derived server-side
 * from the rubric row — never client-supplied.
 */
export const criterionEvalInputSchema = z.object({
  criteria_id: z.coerce.number().int().positive(),
  rubric_id: z.coerce.number().int().positive().nullable().optional(),
  evidence_flag: z.boolean().nullable().optional(),
  evidence_name: z.string().nullable().optional(),
  evidence_type: z.string().nullable().optional(),
  evidence_data: z.string().nullable().optional(),
})

export const patchSubmissionSchema = z.object({
  action: z.enum(["save", "submit"]).default("save"),
  answers: z.array(answerInputSchema).default([]),
  criteria_evals: z.array(criterionEvalInputSchema).default([]),
})

export type CreateSubmissionInput = z.infer<typeof createSubmissionSchema>
export type AnswerInput = z.infer<typeof answerInputSchema>
export type CriterionEvalInput = z.infer<typeof criterionEvalInputSchema>
export type PatchSubmissionInput = z.infer<typeof patchSubmissionSchema>

/* ------------------------- approval workflow (§15) ------------------------ */

export const pipelineQuerySchema = z.object({
  status: z
    .enum(["DRAFT", "RETURNED", "IN_REVIEW", "APPROVED", "SUBMITTED"])
    .optional(),
  stage: z.enum(REVIEW_STAGES).optional(),
  faculty_id: z.coerce.number().int().positive().optional(),
  department_id: z.coerce.number().int().positive().optional(),
  q: z.string().trim().max(200).optional(),
  page: z.coerce.number().int().min(1).default(1),
  pageSize: z.coerce.number().int().min(1).max(100).default(20),
})

/** SUPER_ADMIN routing fix — writes routing ids only (§15.4). */
export const routingPatchSchema = z
  .object({
    faculty_id: z.coerce.number().int().positive().nullable().optional(),
    department_id: z.coerce.number().int().positive().nullable().optional(),
  })
  .refine((v) => v.faculty_id !== undefined || v.department_id !== undefined, {
    message: "Nothing to update",
  })

export type PipelineQuery = z.infer<typeof pipelineQuerySchema>
export type RoutingPatchInput = z.infer<typeof routingPatchSchema>
