"use client"

import * as React from "react"
import { useRouter } from "next/navigation"
import { CheckCircle2, Loader2, Undo2 } from "lucide-react"
import { toast } from "sonner"
import { ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Textarea } from "@/components/ui/textarea"
import { STAGE_LABEL, type ReviewStage } from "@/types/workflow"
import { useDecide } from "./hooks"

/**
 * The reviewer's action panel (§16.3). Approve advances the chain;
 * Return sends the appraisal back to the supervisor with a comment.
 * A comment is REQUIRED for a return — the schema enforces it too.
 */
export function DecisionPanel({
  submissionId,
  stage,
}: {
  submissionId: number
  stage: ReviewStage
}) {
  const router = useRouter()
  const decide = useDecide(submissionId)
  const [mode, setMode] = React.useState<"idle" | "return">("idle")
  const [comment, setComment] = React.useState("")
  const [confirmingApprove, setConfirmingApprove] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const commentOk = comment.trim().length >= 10

  async function submit(decision: "APPROVED" | "RETURNED") {
    setError(null)
    try {
      const res = await decide.mutateAsync({
        stage,
        decision,
        comment: decision === "RETURNED" ? comment.trim() : undefined,
      })
      toast.success(
        decision === "APPROVED"
          ? res.current_stage
            ? `Approved — forwarded to ${STAGE_LABEL[res.current_stage]}`
            : "Approved — the appraisal is finalized"
          : "Returned to the applicant for revision"
      )
      router.push("/reviews")
    } catch (err) {
      if (err instanceof ApiError) {
        setError(err.message)
      } else {
        setError("Could not record the decision. Try again.")
      }
    }
  }

  const busy = decide.isPending

  return (
    <div className="border border-ledger border-l-2 border-l-stamp bg-card p-5 space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <div>
          <h2 className="register-title text-lg">Your decision — {STAGE_LABEL[stage]}</h2>
          <p className="text-xs text-muted-foreground mt-0.5">
            Approving moves the appraisal to the next desk. Returning sends it
            back to the applicant with your comment.
          </p>
        </div>
        <div className="flex gap-2">
          {confirmingApprove ? (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => setConfirmingApprove(false)}
              >
                Cancel
              </Button>
              <Button size="sm" disabled={busy} onClick={() => void submit("APPROVED")}>
                {busy ? <Loader2 size={14} className="animate-spin" /> : <CheckCircle2 size={14} />}
                Confirm approve
              </Button>
            </>
          ) : (
            <>
              <Button
                variant="outline"
                size="sm"
                disabled={busy}
                onClick={() => {
                  setMode(mode === "return" ? "idle" : "return")
                  setError(null)
                }}
                className={cn(mode === "return" && "border-warning/60 text-warning")}
              >
                <Undo2 size={14} />
                Return
              </Button>
              <Button size="sm" disabled={busy} onClick={() => setConfirmingApprove(true)}>
                <CheckCircle2 size={14} />
                Approve
              </Button>
            </>
          )}
        </div>
      </div>

      {mode === "return" && (
        <div className="space-y-3 border-t border-ledger pt-4">
          <Textarea
            value={comment}
            onChange={(e) => setComment(e.target.value)}
            placeholder="Tell the applicant what needs to be fixed (required, min 10 characters)…"
            rows={3}
            className="text-sm"
          />
          <div className="flex items-center justify-between">
            <p className="text-xs text-muted-foreground">
              {comment.trim().length}/10+ characters
            </p>
            <Button
              size="sm"
              variant="destructive"
              disabled={!commentOk || busy}
              onClick={() => void submit("RETURNED")}
            >
              {busy ? <Loader2 size={14} className="animate-spin" /> : <Undo2 size={14} />}
              Return to applicant
            </Button>
          </div>
        </div>
      )}

      {error && (
        <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
          {error}
        </p>
      )}
    </div>
  )
}
