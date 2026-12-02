import { createSubmissionSchema, pipelineQuerySchema } from "@/schemas/submission"
import { withAdmin, withMember } from "@/server/http/handler"
import { created, ok } from "@/server/http/response"
import * as submissionsService from "@/server/services/submissions.service"

const TAG = "api/submissions"

/** Admin pipeline monitor (§15.4) — { data, page, pageSize, total }. */
export const GET = withAdmin(TAG, async ({ req }) => {
  const filters = pipelineQuerySchema.parse(
    Object.fromEntries(req.nextUrl.searchParams)
  )
  return ok(await submissionsService.listPipeline(filters))
})

export const POST = withMember(TAG, async ({ req, session, email }) => {
  const { framework_id } = createSubmissionSchema.parse(await req.json())
  const result = await submissionsService.start(email, framework_id, session.user.name ?? "")
  return result.existing ? ok(result) : created(result)
})
