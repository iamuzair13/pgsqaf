import type { UserRole } from "@/types"

/**
 * Single source of truth for route → role access.
 * Read by middleware (redirect/403), server/http wrappers, and the sidebar.
 *
 * Matching is prefix-based: "/frameworks" covers "/frameworks/12/edit".
 * More specific prefixes win over shorter ones.
 *
 * Roles: SUPER_ADMIN (Head PGSR — administers + reviews at HEAD_PGSR),
 * HOD / FACULTY_DEAN (reviewers), FACULTY (applicants).
 */
const ALL_ROLES: readonly UserRole[] = [
  "SUPER_ADMIN",
  "HOD",
  "FACULTY_DEAN",
  "FACULTY",
]

export const ROUTE_ACCESS: Record<string, readonly UserRole[]> = {
  // Admin pages — the Head PGSR manages the system
  "/": ["SUPER_ADMIN"],
  "/frameworks": ["SUPER_ADMIN"],
  "/submissions": ["SUPER_ADMIN"],   // pipeline monitor
  "/setup": ["SUPER_ADMIN"],

  // Applicant pages — any signed-in user may file an appraisal
  "/profile": ALL_ROLES,

  // Reviewer inbox — any signed-in user may reach it; withReviewer
  // narrows to people whose users.role maps to a review stage.
  "/reviews": ALL_ROLES,

  // Admin APIs
  "/api/frameworks": ["SUPER_ADMIN"],
  "/api/faculties": ["SUPER_ADMIN"],
  "/api/departments": ["SUPER_ADMIN"],
  "/api/programs": ["SUPER_ADMIN"],
  "/api/users": ["SUPER_ADMIN"],

  // Member APIs — any signed-in user; scoped by session.user.email
  // inside the handlers. SAP verification happens in the service when
  // a submission is actually created.
  "/api/profile": ALL_ROLES,
  "/api/submissions": ALL_ROLES,

  // Reviewer APIs — any signed-in user; withReviewer + per-route scope
  // checks enforce actual authority per submission.
  "/api/reviews": ALL_ROLES,
}

/** Paths that never require a token. */
export const PUBLIC_PATHS = ["/sign-in", "/api/auth", "/api/health"]

/** Roles treated as administrative in the UI. */
export const ADMIN_ROLES: readonly UserRole[] = ["SUPER_ADMIN"]

/**
 * Returns the allowed roles for a pathname via longest-prefix match,
 * or null when the path has no explicit rule (any authenticated user).
 */
export function allowedRolesFor(pathname: string): readonly UserRole[] | null {
  let best: string | null = null
  for (const prefix of Object.keys(ROUTE_ACCESS)) {
    if (pathname === prefix || pathname.startsWith(prefix + "/")) {
      if (!best || prefix.length > best.length) best = prefix
    }
  }
  return best ? ROUTE_ACCESS[best] : null
}
