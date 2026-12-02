import { reviewInboxQuerySchema } from "@/schemas/review"
import { withReviewer } from "@/server/http/handler"
import { ok } from "@/server/http/response"
import * as reviewsService from "@/server/services/reviews.service"

const TAG = "api/reviews"

export const GET = withReviewer(TAG, async ({ req, email, assignments }) => {
  const query = reviewInboxQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams)
  )
  return ok(await reviewsService.inbox(email, assignments, query))
})
