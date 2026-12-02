import { BadRequestError } from "@/server/http/errors"
import { withReviewer } from "@/server/http/handler"
import { paramId } from "@/server/http/params"
import * as reviewsService from "@/server/services/reviews.service"

const TAG = "api/reviews/:submissionId/attachments/:answerId"

/**
 * Streams one stored attachment to an authorized reviewer (§15.3).
 * The base64 handling stays behind the service so the future file-storage
 * migration swaps one implementation.
 */
export const GET = withReviewer(TAG, async ({ params, email }) => {
  const row = await reviewsService.attachment(
    email,
    paramId(params.submissionId, "submission ID"),
    paramId(params.answerId, "answer ID")
  )

  // Stored values may be raw base64 or a data: URL — decode either.
  const raw = row.attachment_data ?? ""
  const base64 = raw.includes(",") ? raw.slice(raw.indexOf(",") + 1) : raw
  const bytes = Buffer.from(base64, "base64")
  if (!bytes.length) throw new BadRequestError("Stored attachment is unreadable")

  const name = row.attachment_name ?? "attachment"
  const type = row.attachment_type || "application/octet-stream"

  return new Response(new Uint8Array(bytes), {
    headers: {
      "Content-Type": type,
      "Content-Disposition": `inline; filename="${name.replace(/"/g, "")}"`,
      "Cache-Control": "private, no-store",
    },
  })
})
