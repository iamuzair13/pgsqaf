"use client"

import * as React from "react"
import Link from "next/link"
import { motion } from "framer-motion"
import { ChevronLeft, ChevronRight, ClipboardCheck, Search } from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Skeleton } from "@/components/ui/skeleton"
import {
  DECISION_LABEL,
  REVIEW_STAGES,
  STAGE_LABEL,
  type ReviewDecision,
  type ReviewStage,
} from "@/types/workflow"
import { fadeUp, stagger } from "@/lib/motion"
import { useInbox, useReviewSummary } from "./hooks"
import { EmptyState, ErrorState, RetryButton } from "@/libraries/components/faculty/states"
import type { InboxRow } from "./api"

const PAGE_SIZE = 20

function formatDate(value: string | null) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function daysWaiting(value: string | null) {
  if (!value) return null
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000))
}

function decisionTone(decision: string | null) {
  if (decision === "APPROVED") return "text-success"
  if (decision === "RETURNED") return "text-warning"
  return "text-muted-foreground"
}

function statusLabel(row: InboxRow) {
  if (row.status === "IN_REVIEW" && row.current_stage)
    return `On ${STAGE_LABEL[row.current_stage]} desk`
  if (row.status === "APPROVED") return "Approved"
  if (row.status === "RETURNED") return "Returned"
  if (row.status === "DRAFT") return "Draft"
  return row.status
}

function statusTone(row: InboxRow) {
  if (row.status === "IN_REVIEW") return "bg-stamp/10 text-stamp"
  if (row.status === "APPROVED") return "bg-success/10 text-success"
  if (row.status === "RETURNED") return "bg-warning/10 text-warning"
  return "bg-muted text-muted-foreground"
}

const TH = "px-3 py-0 font-medium"
const TH_LABEL =
  "inline-flex h-9 items-center text-[0.6875rem] uppercase tracking-[0.05em] text-muted-foreground"
const TD = "px-3 py-3"

export function ReviewInbox() {
  const [tab, setTab] = React.useState<"pending" | "decided">("pending")
  const [stage, setStage] = React.useState<ReviewStage | undefined>(undefined)
  const [search, setSearch] = React.useState("")
  const [q, setQ] = React.useState("")
  const [page, setPage] = React.useState(1)

  // Debounce the search box → query key.
  React.useEffect(() => {
    const t = setTimeout(() => {
      setQ(search)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const query = { tab, stage, q, page, pageSize: PAGE_SIZE }
  const inbox = useInbox(query)
  const summary = useReviewSummary()

  const total = inbox.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-6">
      {/* Header + pending counts */}
      <div className="border-b border-ledger pb-4">
        <h1 className="register-title text-3xl leading-tight">
          Review inbox
        </h1>
        <p className="mt-1 text-sm text-muted-foreground">
          {summary.data
            ? `${summary.data.total} appraisal${summary.data.total === 1 ? "" : "s"} waiting for your decision`
            : "Appraisals waiting for your decision"}
        </p>
      </div>

      {/* Desk strip — each stage is a desk the file can be waiting on */}
      <motion.div
        variants={stagger(0.05)}
        initial="hidden"
        animate="show"
        className="flex border-y border-ledger divide-x divide-ledger/60"
      >
        {REVIEW_STAGES.map((s, i) => (
          <motion.button
            key={s}
            variants={fadeUp}
            onClick={() => {
              setStage((cur) => (cur === s ? undefined : s))
              setTab("pending")
              setPage(1)
            }}
            className={cn(
              "flex-1 px-4 py-3 text-left transition-colors",
              stage === s ? "bg-stamp/5" : "hover:bg-muted/30",
              i === 0 && "pl-0"
            )}
          >
            <p className="register-title text-2xl tabular-nums leading-none text-stamp">
              {summary.data?.[s] ?? "—"}
            </p>
            <p className="mt-1 text-[0.6875rem] text-muted-foreground">
              Waiting for {STAGE_LABEL[s]}
            </p>
          </motion.button>
        ))}
      </motion.div>

      {/* Toolbar */}
      <div className="flex flex-wrap items-center gap-3">
        <div className="flex rounded-md border border-ledger p-0.5">
          {(["pending", "decided"] as const).map((t) => (
            <button
              key={t}
              onClick={() => {
                setTab(t)
                setPage(1)
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium capitalize transition-colors",
                tab === t
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {t === "pending" ? "Pending my decision" : "Decided"}
            </button>
          ))}
        </div>
        <div className="relative ml-auto max-w-xs flex-1">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search SAP ID, applicant, email, framework..."
            className="pl-8"
          />
        </div>
      </div>

      {/* List */}
      {inbox.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 5 }).map((_, i) => (
            <Skeleton key={i} className="h-16 w-full rounded-lg" />
          ))}
        </div>
      ) : inbox.isError ? (
        <ErrorState
          title="Couldn't load the inbox"
          help={inbox.error instanceof Error ? inbox.error.message : undefined}
          action={<RetryButton onClick={() => void inbox.refetch()} />}
        />
      ) : !inbox.data?.data.length ? (
        <EmptyState
          title={tab === "pending" ? "Inbox zero" : "Nothing decided yet"}
          help={
            tab === "pending"
              ? "No appraisals are waiting for your review right now."
              : "Appraisals you have already reviewed appear here."
          }
        />
      ) : (
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[0.8125rem]">
            <caption className="sr-only">
              {tab === "pending"
                ? "Appraisals waiting for your decision"
                : "Appraisals you have already decided"}
            </caption>
            <thead>
              <tr className="border-y border-ledger bg-muted/50">
                <th scope="col" className={cn(TH, "pl-4")}>
                  <span className={TH_LABEL}>SAP ID</span>
                </th>
                <th scope="col" className={TH}>
                  <span className={TH_LABEL}>Applicant</span>
                </th>
                <th scope="col" className={cn(TH, "hidden lg:table-cell")}>
                  <span className={TH_LABEL}>Email</span>
                </th>
                <th scope="col" className={cn(TH, "hidden lg:table-cell")}>
                  <span className={TH_LABEL}>Department</span>
                </th>
                <th scope="col" className={cn(TH, "hidden md:table-cell")}>
                  <span className={TH_LABEL}>Framework</span>
                </th>
                <th scope="col" className={cn(TH, "text-right")}>
                  <span className={TH_LABEL}>Submitted</span>
                </th>
                <th scope="col" className={TH}>
                  <span className={TH_LABEL}>Status</span>
                </th>
                {tab === "decided" && (
                  <th scope="col" className={TH}>
                    <span className={TH_LABEL}>My decision</span>
                  </th>
                )}
                <th scope="col" className={cn(TH, "pr-4 text-right")}>
                  <span className={TH_LABEL}>Actions</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {inbox.data.data.map((row) => {
                const days = daysWaiting(row.submitted_at)
                return (
                  <tr
                    key={row.id}
                    className="border-b border-ledger/60 transition-colors last:border-0 hover:bg-muted/30"
                  >
                    {/* SAP ID */}
                    <td className={cn(TD, "pl-4 font-mono text-xs tabular-nums text-muted-foreground")}>
                      {row.erp_id}
                    </td>
                    {/* Applicant */}
                    <td className={TD}>
                      <p className="register-title truncate text-[0.8125rem] leading-tight">
                        {row.applicant_name}
                      </p>
                      {row.review_round > 1 && (
                        <p className="text-[0.625rem] text-muted-foreground">
                          round {row.review_round}
                        </p>
                      )}
                    </td>
                    {/* Email */}
                    <td className={cn(TD, "hidden max-w-[220px] truncate text-xs text-muted-foreground lg:table-cell")}>
                      {row.applicant_email}
                    </td>
                    {/* Department */}
                    <td className={cn(TD, "hidden lg:table-cell")}>
                      <p className="truncate text-xs text-foreground/80">{row.department || "—"}</p>
                      <p className="truncate text-[0.6875rem] text-muted-foreground">{row.faculty || "—"}</p>
                    </td>
                    {/* Framework */}
                    <td className={cn(TD, "hidden max-w-[200px] truncate text-xs text-muted-foreground md:table-cell")}>
                      {row.framework_title}
                    </td>
                    {/* Submitted */}
                    <td className={cn(TD, "whitespace-nowrap text-right")}>
                      <p className="tabular-nums">{formatDate(row.submitted_at)}</p>
                      {tab === "pending" && days !== null && (
                        <p className={cn("text-[0.625rem]", days >= 7 ? "text-warning" : "text-muted-foreground")}>
                          {days}d waiting
                        </p>
                      )}
                    </td>
                    {/* Status */}
                    <td className={TD}>
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-medium",
                          statusTone(row)
                        )}
                      >
                        {statusLabel(row)}
                      </span>
                    </td>
                    {/* My decision — decided tab only */}
                    {tab === "decided" && (
                      <td className={cn(TD, "text-xs font-medium", decisionTone(row.my_decision))}>
                        {row.my_decision ? DECISION_LABEL[row.my_decision as ReviewDecision] : "—"}
                      </td>
                    )}
                    {/* Actions */}
                    <td className={cn(TD, "pr-4 text-right")}>
                      <Button
                        size="sm"
                        variant={tab === "pending" ? "default" : "outline"}
                        render={<Link href={`/reviews/${row.id}`} />}
                      >
                        <ClipboardCheck aria-hidden />
                        {tab === "pending" ? "Review" : "View"}
                      </Button>
                    </td>
                  </tr>
                )
              })}
            </tbody>
          </table>

          {/* Pagination */}
          {totalPages > 1 && (
            <div className="flex items-center justify-between pt-2 text-xs text-muted-foreground">
              <span>
                Page {page} of {totalPages} · {total} total
              </span>
              <div className="flex gap-2">
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page <= 1}
                  onClick={() => setPage((p) => p - 1)}
                >
                  <ChevronLeft size={13} /> Prev
                </Button>
                <Button
                  variant="outline"
                  size="sm"
                  disabled={page >= totalPages}
                  onClick={() => setPage((p) => p + 1)}
                >
                  Next <ChevronRight size={13} />
                </Button>
              </div>
            </div>
          )}
        </div>
      )}
    </div>
  )
}
