/**
 * Application error types. Throw these from services/repos — the http
 * wrappers in handler.ts map them to the standard error response shape:
 * { error: { code, message, details? } }
 */
export class AppError extends Error {
  constructor(
    public readonly status: number,
    public readonly code: string,
    message: string,
    public readonly details?: unknown
  ) {
    super(message)
    this.name = new.target.name
  }
}

export class BadRequestError extends AppError {
  constructor(message = "Bad request", details?: unknown) {
    super(400, "BAD_REQUEST", message, details)
  }
}

export class UnauthorizedError extends AppError {
  constructor(message = "Unauthorized") {
    super(401, "UNAUTHORIZED", message)
  }
}

export class ForbiddenError extends AppError {
  constructor(message = "Forbidden") {
    super(403, "FORBIDDEN", message)
  }
}

export class NotFoundError extends AppError {
  constructor(message = "Not found") {
    super(404, "NOT_FOUND", message)
  }
}

export class ConflictError extends AppError {
  constructor(message = "Conflict", details?: unknown) {
    super(409, "CONFLICT", message, details)
  }
}

/* ------------------------------------------------------------------ */
/*  Approval-workflow codes (CONTEXT.md §15.5)                          */
/* ------------------------------------------------------------------ */

/** 422 — routing ids could not be resolved for this submission. */
export class RoutingUnresolvedError extends AppError {
  constructor(message = "This appraisal cannot be routed to reviewers", details?: unknown) {
    super(422, "ROUTING_UNRESOLVED", message, details)
  }
}

/** 422 — a stage in the chain has no eligible reviewer assigned. */
export class NoEligibleReviewerError extends AppError {
  constructor(message = "No reviewer is assigned for a required stage", details?: unknown) {
    super(422, "NO_ELIGIBLE_REVIEWER", message, details)
  }
}

/** 409 — the submission is not in an editable status. */
export class NotEditableError extends AppError {
  constructor(message = "This submission can no longer be edited", details?: unknown) {
    super(409, "NOT_EDITABLE", message, details)
  }
}

/** 409 — the submission is not waiting at the claimed stage (stale). */
export class InvalidStageError extends AppError {
  constructor(message = "This submission is no longer at that stage", details?: unknown) {
    super(409, "INVALID_STAGE", message, details)
  }
}

/** 403 — the caller holds no active reviewer assignment. */
export class NotReviewerError extends AppError {
  constructor(message = "You do not hold a reviewer role", details?: unknown) {
    super(403, "NOT_REVIEWER", message, details)
  }
}

/** 403 — the caller is a reviewer but not for this stage/scope. */
export class NotAuthorizedForStageError extends AppError {
  constructor(message = "You are not a reviewer for this stage", details?: unknown) {
    super(403, "NOT_AUTHORIZED_FOR_STAGE", message, details)
  }
}

/** 403 — an applicant may never review their own submission. */
export class SelfReviewError extends AppError {
  constructor(message = "You cannot review your own appraisal", details?: unknown) {
    super(403, "SELF_REVIEW_FORBIDDEN", message, details)
  }
}
