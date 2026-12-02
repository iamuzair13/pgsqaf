import { describe, expect, it } from "vitest"
import {
  assigneesFor,
  canAct,
  eligibleAssigneesFor,
  isSkipped,
  nextStage,
  planStart,
  type ReviewerAssignment,
  type RoutingContext,
} from "./stages"

/**
 * Fixture org: faculty 10, department 20. Applicant is applicant@uol.edu.pk.
 * Assignments are stamped out per-test via helpers below.
 */
const assignment = (
  over: Partial<ReviewerAssignment>
): ReviewerAssignment => ({
  email: "someone@uol.edu.pk",
  role: "HOD",
  facultyId: null,
  departmentId: null,
  active: true,
  ...over,
})

const hod = (email: string, dept = 20) =>
  assignment({ email, role: "HOD", departmentId: dept })
const dean = (email: string, fac = 10) =>
  assignment({ email, role: "DEAN", facultyId: fac })
const pgsr = (email: string) => assignment({ email, role: "HEAD_PGSR" })

const ctx = (over: Partial<RoutingContext>): RoutingContext => ({
  applicantEmail: "applicant@uol.edu.pk",
  facultyId: 10,
  departmentId: 20,
  assignments: [],
  ...over,
})

/** Fully staffed chain: one assignee per stage, applicant is nobody. */
const staffed = ctx({
  assignments: [
    hod("hod@uol.edu.pk"),
    dean("dean@uol.edu.pk"),
    pgsr("pgsr@uol.edu.pk"),
  ],
})

describe("assigneesFor", () => {
  it("matches scope: HOD by department, DEAN by faculty, PGSR globally", () => {
    expect(assigneesFor("HOD", staffed).map((a) => a.email)).toEqual(["hod@uol.edu.pk"])
    expect(assigneesFor("DEAN", staffed).map((a) => a.email)).toEqual(["dean@uol.edu.pk"])
    expect(assigneesFor("HEAD_PGSR", staffed).map((a) => a.email)).toEqual(["pgsr@uol.edu.pk"])
  })

  it("ignores inactive assignments", () => {
    const c = ctx({ assignments: [{ ...hod("hod@uol.edu.pk"), active: false }] })
    expect(assigneesFor("HOD", c)).toHaveLength(0)
  })

  it("matches nothing when the routing ids are null", () => {
    const c = ctx({ facultyId: null, departmentId: null, assignments: staffed.assignments })
    expect(assigneesFor("HOD", c)).toHaveLength(0)
    expect(assigneesFor("DEAN", c)).toHaveLength(0)
    // PGSR is scopeless — still matches
    expect(assigneesFor("HEAD_PGSR", c)).toHaveLength(1)
  })
})

describe("isSkipped", () => {
  it("skips HOD when the applicant holds HOD for their own department", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk"), dean("d@uol.edu.pk"), pgsr("p@uol.edu.pk")] })
    expect(isSkipped("HOD", c)).toBe(true)
  })

  it("does not skip when the applicant holds HOD for a DIFFERENT department", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk", 99), hod("hod@uol.edu.pk")] })
    expect(isSkipped("HOD", c)).toBe(false)
  })

  it("never skips HEAD_PGSR even when the applicant holds it", () => {
    const c = ctx({ assignments: [hod("h@uol.edu.pk"), dean("d@uol.edu.pk"), pgsr("applicant@uol.edu.pk"), pgsr("p2@uol.edu.pk")] })
    expect(isSkipped("HEAD_PGSR", c)).toBe(false)
  })
})

describe("planStart", () => {
  it("starts at HOD on a normal chain", () => {
    expect(planStart(staffed)).toEqual({ ok: true, first: "HOD", skipped: [] })
  })

  it("skips HOD and starts at DEAN when the applicant is the HOD", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk"), dean("dean@uol.edu.pk"), pgsr("pgsr@uol.edu.pk")] })
    expect(planStart(c)).toEqual({ ok: true, first: "DEAN", skipped: ["HOD"] })
  })

  it("starts at HOD when the applicant is the dean — DEAN's skip applies when advancing", () => {
    const c = ctx({ assignments: [hod("hod@uol.edu.pk"), dean("applicant@uol.edu.pk"), pgsr("pgsr@uol.edu.pk")] })
    // skipped lists only the stages BEFORE the first — later skips are
    // emitted by nextStage() as the chain advances.
    expect(planStart(c)).toEqual({ ok: true, first: "HOD", skipped: [] })
    expect(isSkipped("DEAN", c)).toBe(true)
  })

  it("skips HOD and DEAN when the applicant holds both, starting at HEAD_PGSR", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk"), dean("applicant@uol.edu.pk"), pgsr("pgsr@uol.edu.pk")] })
    expect(planStart(c)).toEqual({ ok: true, first: "HEAD_PGSR", skipped: ["HOD", "DEAN"] })
  })

  it("fails NO_ELIGIBLE_REVIEWER when the applicant is the only Dean PGSR", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk"), dean("applicant@uol.edu.pk"), pgsr("applicant@uol.edu.pk")] })
    expect(planStart(c)).toEqual({ ok: false, code: "NO_ELIGIBLE_REVIEWER", stage: "HEAD_PGSR" })
  })

  it("fails on the first unstaffed stage", () => {
    const c = ctx({ assignments: [pgsr("pgsr@uol.edu.pk")] }) // no HOD, no Dean
    expect(planStart(c)).toEqual({ ok: false, code: "NO_ELIGIBLE_REVIEWER", stage: "HOD" })
  })

  it("a second eligible reviewer is required — applicant's own assignment does not count", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk"), dean("applicant@uol.edu.pk"), pgsr("applicant@uol.edu.pk"), pgsr("p2@uol.edu.pk")] })
    expect(planStart(c)).toEqual({ ok: true, first: "HEAD_PGSR", skipped: ["HOD", "DEAN"] })
    expect(eligibleAssigneesFor("HEAD_PGSR", c).map((a) => a.email)).toEqual(["p2@uol.edu.pk"])
  })
})

describe("nextStage", () => {
  it("advances HOD → DEAN → HEAD_PGSR → done", () => {
    expect(nextStage("HOD", staffed)).toEqual({ next: "DEAN", skipped: [] })
    expect(nextStage("DEAN", staffed)).toEqual({ next: "HEAD_PGSR", skipped: [] })
    expect(nextStage("HEAD_PGSR", staffed)).toEqual({ next: null, skipped: [] })
  })

  it("skips a stage the applicant holds when advancing", () => {
    const c = ctx({ assignments: [hod("h@uol.edu.pk"), dean("applicant@uol.edu.pk"), pgsr("p@uol.edu.pk")] })
    expect(nextStage("HOD", c)).toEqual({ next: "HEAD_PGSR", skipped: ["DEAN"] })
  })

  it("does not require eligibility to advance — pending is fine", () => {
    const c = ctx({ assignments: [hod("h@uol.edu.pk")] }) // nobody after HOD
    expect(nextStage("HOD", c)).toEqual({ next: "DEAN", skipped: [] })
  })
})

describe("canAct", () => {
  it("allows the scope-matched assignee", () => {
    expect(canAct("HOD", "hod@uol.edu.pk", staffed)).toBe(true)
    expect(canAct("DEAN", "dean@uol.edu.pk", staffed)).toBe(true)
    expect(canAct("HEAD_PGSR", "pgsr@uol.edu.pk", staffed)).toBe(true)
  })

  it("denies a reviewer acting at the wrong stage", () => {
    expect(canAct("DEAN", "hod@uol.edu.pk", staffed)).toBe(false)
    expect(canAct("HOD", "dean@uol.edu.pk", staffed)).toBe(false)
  })

  it("denies HOD of a different department and Dean of a different faculty", () => {
    const c = ctx({
      assignments: [hod("other-hod@uol.edu.pk", 99), dean("other-dean@uol.edu.pk", 88)],
    })
    expect(canAct("HOD", "other-hod@uol.edu.pk", c)).toBe(false)
    expect(canAct("DEAN", "other-dean@uol.edu.pk", c)).toBe(false)
  })

  it("denies the applicant even when they hold the role", () => {
    const c = ctx({ assignments: [hod("applicant@uol.edu.pk"), dean("applicant@uol.edu.pk"), pgsr("applicant@uol.edu.pk")] })
    expect(canAct("HOD", "applicant@uol.edu.pk", c)).toBe(false)
    expect(canAct("DEAN", "applicant@uol.edu.pk", c)).toBe(false)
    expect(canAct("HEAD_PGSR", "applicant@uol.edu.pk", c)).toBe(false)
  })

  it("normalizes email case and whitespace on both sides", () => {
    const c = ctx({ applicantEmail: "applicant@uol.edu.pk", assignments: [hod("HoD@UOL.edu.pk")] })
    expect(canAct("HOD", "  hod@uol.edu.pk ", c)).toBe(true)
    expect(canAct("HOD", " APPLICANT@uol.edu.pk ", c)).toBe(false)
  })

  it("any one of several assignees can act", () => {
    const c = ctx({ assignments: [hod("h1@uol.edu.pk"), hod("h2@uol.edu.pk"), dean("d@uol.edu.pk"), pgsr("p@uol.edu.pk")] })
    expect(canAct("HOD", "h1@uol.edu.pk", c)).toBe(true)
    expect(canAct("HOD", "h2@uol.edu.pk", c)).toBe(true)
  })
})
