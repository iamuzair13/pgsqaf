import { reviewDecisionSchema } from "@/schemas/review"
import { withReviewer } from "@/server/http/handler"
import { paramId } from "@/server/http/params"
import { ok } from "@/server/http/response"
import * as reviewsService from "@/server/services/reviews.service"

const TAG = "api/reviews/:submissionId/decision"

export const POST = withReviewer(TAG, async ({ req, params, session, email }) => {
  const input = reviewDecisionSchema.parse(await req.json())
  return ok(
    await reviewsService.decide(
      email,
      session.user.name ?? null,
      paramId(params.submissionId, "submission ID"),
      input
    )
  )
})
