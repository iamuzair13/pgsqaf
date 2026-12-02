import { NextRequest, NextResponse } from "next/server"
import { ZodError } from "zod"
import type { Session } from "next-auth"
import { auth } from "@/lib/auth"
import type { UserRole } from "@/types"
import { AppError, ForbiddenError, NotReviewerError, UnauthorizedError } from "./errors"
import { fail } from "./response"
import { listActiveByEmail } from "@/server/repos/reviewers.repo"
import type { ReviewerAssignment } from "@/server/workflow/stages"

export interface RouteContext<P = Record<string, string>> {
  req: NextRequest
  params: P
  session: Session
}

export interface MemberContext<P = Record<string, string>>
  extends RouteContext<P> {
  /** The signed-in person's email — their SAP-verified identity. */
  email: string
}

export interface ReviewerContext<P = Record<string, string>>
  extends MemberContext<P> {
  /** The caller's reviewer roles (users rows) — loaded fresh every request. */
  assignments: ReviewerAssignment[]
}

type RouteParams = { params: Promise<Record<string, string>> }

type Handler<C> = (ctx: C) => Promise<NextResponse | Response>

/**
 * Wraps a route handler with:
 *   auth → await params → try/catch → standard error mapping → request logging.
 */
function wrap<P, C extends RouteContext<P>>(
  tag: string,
  getContext: (
    req: NextRequest,
    params: P
  ) => Promise<{ ctx?: C; error?: NextResponse }>,
  handler: Handler<C>
) {
  return async (req: NextRequest, route: RouteParams) => {
    try {
      const params = (await route.params) as P
      const { ctx, error } = await getContext(req, params)
      if (error) return error
      return await handler(ctx as C)
    } catch (err) {
      return mapError(tag, err)
    }
  }
}

function mapError(tag: string, err: unknown): NextResponse {
  if (err instanceof ZodError) {
    return fail(400, "VALIDATION_ERROR", "Invalid request data", err.issues)
  }
  if (err instanceof AppError) {
    return fail(err.status, err.code, err.message, err.details)
  }
  console.error(`[${tag}]`, err)
  return fail(500, "INTERNAL_ERROR", "Something went wrong")
}

/** Any authenticated session. */
export function withAuth<P = Record<string, string>>(
  tag: string,
  handler: Handler<RouteContext<P>>
) {
  return wrap<P, RouteContext<P>>(tag, async (req, params: P) => {
    const session = await auth()
    if (!session?.user) return { error: toResponse(new UnauthorizedError()) }
    return { ctx: { req, params, session } }
  }, handler)
}

/** Session must have one of the given roles. */
export function withRoles<P = Record<string, string>>(
  tag: string,
  roles: readonly UserRole[],
  handler: Handler<RouteContext<P>>
) {
  return wrap<P, RouteContext<P>>(tag, async (req, params: P) => {
    const session = await auth()
    if (!session?.user) return { error: toResponse(new UnauthorizedError()) }
    if (!roles.includes(session.user.role)) {
      return { error: toResponse(new ForbiddenError("Forbidden: insufficient role")) }
    }
    return { ctx: { req, params, session } }
  }, handler)
}

/** SUPER_ADMIN only — administration belongs to the Head PGSR. */
export function withAdmin<P = Record<string, string>>(
  tag: string,
  handler: Handler<RouteContext<P>>
) {
  return withRoles<P>(tag, ["SUPER_ADMIN"], handler)
}

/** SUPER_ADMIN only. */
export function withSuperAdmin<P = Record<string, string>>(
  tag: string,
  handler: Handler<RouteContext<P>>
) {
  return withRoles<P>(tag, ["SUPER_ADMIN"], handler)
}

/**
 * Any authenticated member (faculty or admin). The email is the
 * submission identity; SAP enrichment happens in the service when
 * a record exists for that email — it is not a membership gate.
 */
export function withMember<P = Record<string, string>>(
  tag: string,
  handler: Handler<MemberContext<P>>
) {
  return wrap<P, MemberContext<P>>(tag, async (req, params: P) => {
    const session = await auth()
    if (!session?.user) return { error: toResponse(new UnauthorizedError()) }
    if (!session.user.email) {
      return { error: toResponse(new ForbiddenError("No identity on this session")) }
    }
    return { ctx: { req, params, session, email: session.user.email } }
  }, handler)
}

/**
 * A member who holds at least one ACTIVE reviewer assignment (§12.3).
 * Assignments come from the DB on every request — never the JWT — so a
 * revoked HOD loses access immediately, not at token expiry.
 */
export function withReviewer<P = Record<string, string>>(
  tag: string,
  handler: Handler<ReviewerContext<P>>
) {
  return wrap<P, ReviewerContext<P>>(tag, async (req, params: P) => {
    const session = await auth()
    if (!session?.user) return { error: toResponse(new UnauthorizedError()) }
    if (!session.user.email) {
      return { error: toResponse(new ForbiddenError("No identity on this session")) }
    }
    const email = session.user.email.toLowerCase()
    const rows = await listActiveByEmail(email)
    if (!rows.length) {
      return { error: toResponse(new NotReviewerError()) }
    }
    const assignments: ReviewerAssignment[] = rows.map((a) => ({
      email: a.email,
      role: a.role,
      facultyId: a.faculty_id,
      departmentId: a.department_id,
      active: a.active,
    }))
    return { ctx: { req, params, session, email, assignments } }
  }, handler)
}

function toResponse(err: AppError): NextResponse {
  return fail(err.status, err.code, err.message, err.details)
}
