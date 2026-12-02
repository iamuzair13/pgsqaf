import { withReviewer } from "@/server/http/handler"
import { paramId } from "@/server/http/params"
import { ok } from "@/server/http/response"
import * as reviewsService from "@/server/services/reviews.service"

const TAG = "api/reviews/:submissionId"

export const GET = withReviewer(TAG, async ({ params, email }) =>
  ok(await reviewsService.detail(email, paramId(params.submissionId, "submission ID")))
)
