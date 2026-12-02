import { withReviewer } from "@/server/http/handler"
import { ok } from "@/server/http/response"
import * as reviewsService from "@/server/services/reviews.service"

const TAG = "api/reviews/summary"

export const GET = withReviewer(TAG, async ({ email, assignments }) =>
  ok(await reviewsService.summary(email, assignments))
)
