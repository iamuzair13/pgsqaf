/**
 * Workflow notification hook (CONTEXT.md §17).
 *
 * Email notifications are out of scope for the approval-workflow change.
 * Callers invoke this AFTER the transaction commits — never inside one —
 * so a future SMTP/in-app implementation can be dropped in without
 * touching the services.
 */

export type WorkflowEvent = "SUBMITTED_TO_STAGE" | "RETURNED" | "APPROVED"

export interface WorkflowEventPayload {
  submissionId: number
  stage?: string
  applicantEmail?: string
  reviewerEmail?: string
}

export async function notifyWorkflowEvent(
  event: WorkflowEvent,
  payload: WorkflowEventPayload
): Promise<void> {
  // no-op — see CONTEXT.md §17
  void event
  void payload
}
