import { routingPatchSchema } from "@/schemas/submission"
import { withSuperAdmin } from "@/server/http/handler"
import { paramId } from "@/server/http/params"
import { ok } from "@/server/http/response"
import * as submissionsService from "@/server/services/submissions.service"

const TAG = "api/submissions/:id/routing"

/** SUPER_ADMIN fix for unresolved/incorrect routing (§15.4). */
export const PATCH = withSuperAdmin(TAG, async ({ req, params }) => {
  const input = routingPatchSchema.parse(await req.json())
  return ok(
    await submissionsService.updateRouting(paramId(params.id, "submission ID"), input)
  )
})
