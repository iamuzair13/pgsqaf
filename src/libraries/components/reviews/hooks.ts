"use client"

import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import {
  fetchInbox,
  fetchReviewDetail,
  fetchReviewSummary,
  postDecision,
  type DecisionInput,
  type InboxQuery,
} from "./api"

const KEYS = {
  inbox: (q: InboxQuery) => ["reviews", "inbox", q] as const,
  summary: ["reviews", "summary"] as const,
  detail: (id: number) => ["reviews", "detail", id] as const,
}

export function useInbox(query: InboxQuery) {
  return useQuery({ queryKey: KEYS.inbox(query), queryFn: () => fetchInbox(query) })
}

export function useReviewSummary() {
  return useQuery({
    queryKey: KEYS.summary,
    queryFn: fetchReviewSummary,
    refetchInterval: 60_000,
  })
}

export function useReviewDetail(submissionId: number) {
  return useQuery({
    queryKey: KEYS.detail(submissionId),
    queryFn: () => fetchReviewDetail(submissionId),
  })
}

export function useDecide(submissionId: number) {
  const qc = useQueryClient()
  return useMutation({
    mutationFn: (input: DecisionInput) => postDecision(submissionId, input),
    onSuccess: () => {
      qc.invalidateQueries({ queryKey: ["reviews"] })
    },
  })
}
