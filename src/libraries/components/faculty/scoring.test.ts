import { describe, expect, it } from "vitest"
import {
  evalComplete,
  emptyEval,
  missingTyped,
  typedAnswered,
  type EvalDrafts,
} from "./scoring"
import type { SubmissionAnswer, SubmissionCriteria } from "@/types"

const answer = (over: Partial<SubmissionAnswer> = {}): SubmissionAnswer => ({
  indicator_id: 1,
  rubric_id: null,
  score: null,
  response: "",
  answer_bool: null,
  answer_number: null,
  attachment_name: null,
  attachment_type: null,
  attachment_data: null,
  ...over,
})

const criterion = (over: Partial<SubmissionCriteria> = {}): SubmissionCriteria => ({
  id: 1,
  framework_id: 1,
  title: "C",
  domain: "D",
  measure: "M",
  total_weight: 25,
  display_order: 0,
  indicators: [],
  rubrics: [],
  eval: null,
  ...over,
})

describe("typedAnswered", () => {
  it("YES_NO counts false as a valid response", () => {
    const ind = { response_type: "YES_NO" }
    expect(typedAnswered(ind, answer({ answer_bool: true }))).toBe(true)
    expect(typedAnswered(ind, answer({ answer_bool: false }))).toBe(true)
    expect(typedAnswered(ind, answer())).toBe(false)
    expect(typedAnswered(ind, null)).toBe(false)
  })

  it("NUMERIC counts 0 as a valid response", () => {
    const ind = { response_type: "NUMERIC" }
    expect(typedAnswered(ind, answer({ answer_number: 42 }))).toBe(true)
    expect(typedAnswered(ind, answer({ answer_number: 0 }))).toBe(true)
    expect(typedAnswered(ind, answer())).toBe(false)
  })

  it("TEXT requires a non-empty trimmed response", () => {
    const ind = { response_type: "TEXT" }
    expect(typedAnswered(ind, answer({ response: "evidence text" }))).toBe(true)
    expect(typedAnswered(ind, answer({ response: "   " }))).toBe(false)
    expect(typedAnswered(ind, answer())).toBe(false)
  })
})

describe("evalComplete", () => {
  it("needs both a rubric grade and an evidence Yes/No — upload optional", () => {
    expect(evalComplete({ ...emptyEval(), rubric_id: 5, evidence_flag: true })).toBe(true)
    expect(evalComplete({ ...emptyEval(), rubric_id: 5, evidence_flag: false })).toBe(true)
    expect(evalComplete({ ...emptyEval(), rubric_id: 5 })).toBe(false)
    expect(evalComplete({ ...emptyEval(), evidence_flag: true })).toBe(false)
    expect(evalComplete(null)).toBe(false)
  })
})

describe("missingTyped", () => {
  const criteria: SubmissionCriteria[] = [
    criterion({
      id: 10,
      indicators: [
        { id: 101, criteria_id: 10, question: "q", weight: 10, require_attachment: false, response_type: "YES_NO", display_order: 0, answer: null },
        { id: 102, criteria_id: 10, question: "q2", weight: 15, require_attachment: false, response_type: "TEXT", display_order: 1, answer: null },
      ],
    }),
  ]

  it("flags unanswered indicators and incomplete criteria evals", () => {
    const evals: EvalDrafts = { 10: emptyEval() }
    const m = missingTyped(criteria, {}, evals)
    expect(m.indicatorIds.has(101)).toBe(true)
    expect(m.indicatorIds.has(102)).toBe(true)
    expect(m.criteriaIds.has(10)).toBe(true)
    expect(m.count).toBe(3)
  })

  it("clears when indicators are answered and the eval is complete", () => {
    const evals: EvalDrafts = {
      10: { ...emptyEval(), rubric_id: 7, evidence_flag: true },
    }
    const m = missingTyped(criteria, {
      101: answer({ indicator_id: 101, answer_bool: false }),
      102: answer({ indicator_id: 102, response: "done" }),
    }, evals)
    expect(m.count).toBe(0)
  })
})
