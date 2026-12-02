"use client"

import * as React from "react"
import { useId, useMemo, useState } from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import {
  AlertTriangle,
  ArrowDownRight,
  ArrowUpDown,
  ArrowUpRight,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  ClipboardCheck,
  Ellipsis,
  Eye,
  ListFilter,
  Loader2,
  Search,
  Undo2,
} from "lucide-react"
import {
  Area,
  AreaChart,
  CartesianGrid,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
} from "recharts"
import { useMutation } from "@tanstack/react-query"
import { toast } from "sonner"

import { ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Tabs, TabsContent, TabsList, TabsTrigger } from "@/components/ui/tabs"
import {
  Card,
  CardContent,
  CardDescription,
  CardFooter,
  CardHeader,
  CardTitle,
} from "@/components/ui/card"
import { Avatar, AvatarFallback } from "@/components/ui/avatar"
import { Button } from "@/components/ui/button"
import {
  Dialog,
  DialogClose,
  DialogContent,
  DialogDescription,
  DialogFooter,
  DialogHeader,
  DialogTitle,
} from "@/components/ui/dialog"
import {
  DropdownMenu,
  DropdownMenuContent,
  DropdownMenuGroup,
  DropdownMenuItem,
  DropdownMenuLabel,
  DropdownMenuSeparator,
  DropdownMenuTrigger,
} from "@/components/ui/dropdown-menu"
import {
  submissionStatusLabel,
  type ReviewStage,
  type SubmissionStatus,
} from "@/types/workflow"
import type { DocketData, DocketMonth, DocketRow } from "@/server/analytics/docket"
import { postDecision } from "@/libraries/components/reviews/api"
import { Textarea } from "@/components/ui/textarea"

/* ------------------------------------------------------------------ */
/*  Helpers                                                           */
/* ------------------------------------------------------------------ */

const FOCUS =
  "focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-stamp/40"

function daysWaiting(value: string | null) {
  if (!value) return null
  return Math.max(0, Math.floor((Date.now() - new Date(value).getTime()) / 86_400_000))
}

function formatDate(value: string | null) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function initials(name: string) {
  return name
    .split(" ")
    .filter(Boolean)
    .slice(0, 2)
    .map((p) => p[0]!.toUpperCase())
    .join("")
}

/** Monotone cubic interpolation — never overshoots below zero for counts. */
function smoothPath(pts: number[][]) {
  if (pts.length < 2) return ""
  const n = pts.length
  const dx: number[] = []
  const slope: number[] = []
  for (let i = 0; i < n - 1; i += 1) {
    dx.push(pts[i + 1][0] - pts[i][0])
    slope.push((pts[i + 1][1] - pts[i][1]) / (dx[i] || 1))
  }
  const m: number[] = [slope[0]]
  for (let i = 1; i < n - 1; i += 1) {
    m.push(
      slope[i - 1] * slope[i] <= 0
        ? 0
        : (3 * (dx[i - 1] + dx[i])) /
            ((2 * dx[i] + dx[i - 1]) / slope[i - 1] +
              (dx[i] + 2 * dx[i - 1]) / slope[i])
    )
  }
  m.push(slope[n - 2])
  let d = `M ${pts[0][0].toFixed(2)} ${pts[0][1].toFixed(2)}`
  for (let i = 0; i < n - 1; i += 1) {
    const [x0, y0] = pts[i]
    const [x1, y1] = pts[i + 1]
    const h = dx[i] / 3
    d += ` C ${(x0 + h).toFixed(2)} ${(y0 + m[i] * h).toFixed(2)}, ${(x1 - h).toFixed(2)} ${(y1 - m[i + 1] * h).toFixed(2)}, ${x1.toFixed(2)} ${y1.toFixed(2)}`
  }
  return d
}

function Sparkline({ values, color }: { values: number[]; color: string }) {
  const w = 88
  const h = 34
  const gid = useId()
  if (values.length < 2) return null
  const min = Math.min(...values)
  const max = Math.max(...values)
  const pts = values.map((v, i) => [
    (i / (values.length - 1)) * (w - 4) + 2,
    h - 3 - ((v - min) / (max - min || 1)) * (h - 6),
  ])
  const d = smoothPath(pts)
  const last = pts[pts.length - 1]
  return (
    <svg aria-hidden width={w} height={h} viewBox={`0 0 ${w} ${h}`} className="shrink-0">
      <defs>
        <linearGradient id={gid} x1="0" x2="0" y1="0" y2="1">
          <stop offset="0" stopColor={color} stopOpacity="0.22" />
          <stop offset="1" stopColor={color} stopOpacity="0" />
        </linearGradient>
      </defs>
      <path d={`${d} L ${last[0]} ${h} L ${pts[0][0]} ${h} Z`} fill={`url(#${gid})`} />
      <path
        d={d}
        fill="none"
        stroke={color}
        strokeWidth="1.5"
        strokeLinecap="round"
        strokeLinejoin="round"
      />
      <circle cx={last[0]} cy={last[1]} r="2.5" fill={color} stroke="var(--card)" strokeWidth="1.5" />
    </svg>
  )
}

/* ------------------------------------------------------------------ */
/*  Range control (segmented radio group)                              */
/* ------------------------------------------------------------------ */

type Range = "3m" | "6m" | "12m"
const RANGES: { id: Range; label: string }[] = [
  { id: "3m", label: "3M" },
  { id: "6m", label: "6M" },
  { id: "12m", label: "12M" },
]

function RangeControl({
  value,
  onChange,
}: {
  value: Range
  onChange: (r: Range) => void
}) {
  return (
    <div
      role="radiogroup"
      aria-label="Chart range"
      className="inline-flex items-center gap-0.5 rounded-lg border border-border bg-muted/60 p-1"
    >
      {RANGES.map((r) => (
        <button
          key={r.id}
          type="button"
          role="radio"
          aria-checked={value === r.id}
          onClick={() => onChange(r.id)}
          className={cn(
            "h-6.5 cursor-pointer rounded-md px-3 font-mono text-[0.6875rem] font-medium tabular-nums transition-colors",
            value === r.id
              ? "bg-card text-foreground shadow-sm"
              : "text-muted-foreground hover:text-foreground",
            FOCUS
          )}
        >
          {r.label}
        </button>
      ))}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  KPI cards                                                          */
/* ------------------------------------------------------------------ */

function pctChange(now: number, before: number): number | null {
  if (before === 0) return null
  return ((now - before) / before) * 100
}

function KpiCards({ data, months }: { data: DocketData; months: DocketMonth[] }) {
  const filed = months.map((m) => m.filed)
  const decided = months.map((m) => m.decided)
  const last = months.length - 1

  const kpis: {
    label: string
    value: number
    caption: string
    spark: number[]
    color: string
    delta: number | null
    lowerIsBetter?: boolean
  }[] = [
    {
      label: "Total filed",
      value: data.counts.total,
      caption: "all applications",
      spark: filed,
      color: "var(--stamp)",
      delta: pctChange(filed[last] ?? 0, filed[last - 1] ?? 0),
    },
    {
      label: "In review",
      value: data.counts.inReview,
      caption:
        data.unassigned > 0
          ? `${data.unassigned} with no named reviewer`
          : "moving between desks",
      spark: filed.map((v, i) => v - (decided[i] ?? 0) + 1),
      color: "var(--primary)",
      delta: null,
    },
    {
      label: "Returned",
      value: data.counts.returned,
      caption: "back with the applicant",
      spark: decided,
      color: "var(--mature)",
      delta: null,
      lowerIsBetter: true,
    },
    {
      label: "Approved",
      value: data.counts.approved,
      caption: "completed appraisals",
      spark: decided,
      color: "var(--success)",
      delta: pctChange(decided[last] ?? 0, decided[last - 1] ?? 0),
    },
  ]

  return (
    <div className="grid grid-cols-2 gap-3 xl:grid-cols-4">
      {kpis.map((k) => {
        const up = (k.delta ?? 0) >= 0
        const good = k.lowerIsBetter ? !up : up
        const Arrow = up ? ArrowUpRight : ArrowDownRight
        return (
          <Card key={k.label} size="sm" className="gap-2 py-4">
            <CardContent className="px-4">
              <div className="flex items-start justify-between gap-2">
                <p className="text-[0.8125rem] font-medium text-muted-foreground">
                  {k.label}
                </p>
                <Sparkline values={k.spark} color={k.color} />
              </div>
              <p className="mt-1 text-[1.75rem] font-semibold leading-none tracking-tight tabular-nums">
                {k.value}
              </p>
              <p className="mt-1.5 flex items-center gap-1.5 text-[0.6875rem] text-muted-foreground">
                {k.delta !== null ? (
                  <span
                    className={cn(
                      "inline-flex items-center gap-0.5 rounded-md px-1 py-0.5 font-medium tabular-nums",
                      good
                        ? "bg-success/10 text-success"
                        : "bg-destructive/10 text-destructive"
                    )}
                  >
                    <Arrow aria-hidden className="size-3" strokeWidth={2.25} />
                    {up ? "+" : "−"}
                    {Math.abs(k.delta).toFixed(0)}%
                  </span>
                ) : null}
                <span className="truncate">
                  {k.delta !== null ? "vs last month" : k.caption}
                </span>
              </p>
            </CardContent>
          </Card>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Activity chart (recharts)                                          */
/* ------------------------------------------------------------------ */

interface ChartTooltipProps {
  active?: boolean
  payload?: {
    dataKey?: string
    name?: string
    value?: number
    color?: string
  }[]
  label?: string
}

function ChartTooltip({ active, payload, label }: ChartTooltipProps) {
  if (!active || !payload?.length) return null
  return (
    <div className="rounded-lg border border-border bg-popover px-3 py-2 text-xs shadow-md">
      <p className="font-medium text-foreground">{label}</p>
      {payload.map((p) => (
        <p key={p.dataKey} className="mt-1 flex items-center gap-2 text-muted-foreground">
          <span
            aria-hidden
            className="size-2 rounded-full"
            style={{ background: p.color }}
          />
          {p.name === "filed" ? "Filed" : "Decisions"}
          <span className="ml-auto pl-4 font-semibold tabular-nums text-foreground">
            {p.value}
          </span>
        </p>
      ))}
    </div>
  )
}

function ActivityChart({ months }: { months: DocketMonth[] }) {
  const totalFiled = months.reduce((s, m) => s + m.filed, 0)
  const totalDecided = months.reduce((s, m) => s + m.decided, 0)
  return (
    <Card hover={false} className="min-w-0">
      <CardHeader>
        <div className="flex items-start justify-between gap-3">
          <div>
            <CardTitle>Application activity</CardTitle>
            <CardDescription>
              {totalFiled} filed · {totalDecided} decisions in this period
            </CardDescription>
          </div>
          <ul className="flex items-center gap-3 pt-0.5 text-[0.6875rem] text-muted-foreground" aria-label="Legend">
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full" style={{ background: "var(--stamp)" }} />
              Filed
            </li>
            <li className="flex items-center gap-1.5">
              <span aria-hidden className="size-2 rounded-full" style={{ background: "var(--mature)" }} />
              Decisions
            </li>
          </ul>
        </div>
      </CardHeader>
      <CardContent className="px-2">
        <ResponsiveContainer width="100%" height={252}>
          <AreaChart data={months} margin={{ top: 4, right: 12, left: -16, bottom: 0 }}>
            <defs>
              <linearGradient id="docket-filed" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--stamp)" stopOpacity={0.28} />
                <stop offset="1" stopColor="var(--stamp)" stopOpacity={0} />
              </linearGradient>
              <linearGradient id="docket-decided" x1="0" y1="0" x2="0" y2="1">
                <stop offset="0" stopColor="var(--mature)" stopOpacity={0.22} />
                <stop offset="1" stopColor="var(--mature)" stopOpacity={0} />
              </linearGradient>
            </defs>
            <CartesianGrid strokeDasharray="3 3" stroke="var(--border)" vertical={false} />
            <XAxis
              dataKey="tick"
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
            />
            <YAxis
              allowDecimals={false}
              tick={{ fontSize: 11, fill: "var(--muted-foreground)" }}
              axisLine={false}
              tickLine={false}
              width={36}
            />
            <Tooltip content={<ChartTooltip />} cursor={{ stroke: "var(--border)" }} />
            <Area
              type="monotone"
              dataKey="filed"
              name="filed"
              stroke="var(--stamp)"
              strokeWidth={2}
              fill="url(#docket-filed)"
              activeDot={{ r: 4 }}
            />
            <Area
              type="monotone"
              dataKey="decided"
              name="decided"
              stroke="var(--mature)"
              strokeWidth={1.75}
              strokeDasharray="5 3"
              fill="url(#docket-decided)"
            />
          </AreaChart>
        </ResponsiveContainer>
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/*  Queue by desk — tracking across the three system roles             */
/* ------------------------------------------------------------------ */

const DESKS: { stage: ReviewStage; label: string; role: string }[] = [
  { stage: "HOD", label: "HOD", role: "Head of Department" },
  { stage: "DEAN", label: "Dean", role: "Faculty Dean" },
  { stage: "HEAD_PGSR", label: "Head PGSR", role: "Head PGSR" },
]

function deskStats(rows: DocketRow[], stage: ReviewStage) {
  const waiting = rows.filter((r) => r.status === "IN_REVIEW" && r.waiting_on === stage)
  const days = waiting.map((r) => daysWaiting(r.submitted_at) ?? 0)
  const avg = days.length ? Math.round(days.reduce((s, d) => s + d, 0) / days.length) : 0
  return { waiting, avg }
}

function DeskQueue({ data }: { data: DocketData }) {
  const maxWaiting = Math.max(1, ...data.desks.map((d) => d.waiting))
  return (
    <Card hover={false} className="min-w-0">
      <CardHeader>
        <CardTitle>Queue by desk</CardTitle>
        <CardDescription>Live workload at each reviewer role</CardDescription>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-4">
        {DESKS.map((d, i) => {
          const { waiting, avg } = deskStats(data.rows, d.stage)
          const count = data.desks.find((x) => x.stage === d.stage)?.waiting ?? 0
          return (
            <div key={d.stage}>
              <div className="flex items-baseline justify-between gap-2 text-[0.8125rem]">
                <span className="flex items-center gap-2">
                  <span
                    aria-hidden
                    className={cn(
                      "inline-flex size-5 items-center justify-center rounded-md text-[0.625rem] font-semibold text-white",
                      i === 0 ? "bg-stamp" : i === 1 ? "bg-ink/70" : "bg-maroon"
                    )}
                  >
                    {d.label[0]}
                  </span>
                  <span className="font-medium text-foreground">{d.role}</span>
                </span>
                <span className="tabular-nums text-muted-foreground">
                  <span className="text-sm font-semibold text-foreground">{count}</span> waiting
                </span>
              </div>
              <div aria-hidden className="mt-2 h-2 overflow-hidden rounded-full bg-muted">
                <div
                  className={cn(
                    "h-full rounded-full transition-all duration-500",
                    i === 0 ? "bg-stamp" : i === 1 ? "bg-ink/70" : "bg-maroon"
                  )}
                  style={{ width: `${(count / maxWaiting) * 100}%` }}
                />
              </div>
              <p className="mt-1 text-[0.6875rem] text-muted-foreground">
                {waiting.length ? `avg ${avg}d waiting` : "queue clear"}
              </p>
            </div>
          )
        })}
        {data.unassigned > 0 && (
          <p className="flex items-start gap-1.5 rounded-lg bg-warning/10 px-3 py-2 text-[0.75rem] text-warning">
            <AlertTriangle aria-hidden className="mt-0.5 size-3.5 shrink-0" />
            {data.unassigned} {data.unassigned === 1 ? "entry" : "entries"} with no named
            reviewer — fix routing from the table below.
          </p>
        )}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/*  Desk cards (Desks tab)                                             */
/* ------------------------------------------------------------------ */

function DeskBoard({ data }: { data: DocketData }) {
  return (
    <div className="grid grid-cols-1 gap-3 md:grid-cols-3">
      {DESKS.map((d) => {
        const { waiting, avg } = deskStats(data.rows, d.stage)
        return (
          <Card key={d.stage} hover={false} className="min-w-0">
            <CardHeader divider>
              <div className="flex items-baseline justify-between">
                <div>
                  <CardTitle>{d.role}</CardTitle>
                  <CardDescription>
                    {waiting.length} in queue
                    {waiting.length ? ` · avg ${avg}d` : ""}
                  </CardDescription>
                </div>
                <p className="text-3xl font-semibold leading-none tabular-nums">
                  {waiting.length}
                </p>
              </div>
            </CardHeader>
            <CardContent>
              {waiting.length === 0 ? (
                <p className="py-6 text-center text-[0.8125rem] text-muted-foreground">
                  Nothing at this desk.
                </p>
              ) : (
                <ul className="divide-y divide-border">
                  {waiting.slice(0, 4).map((r) => (
                    <li key={r.id} className="flex items-center gap-2.5 py-2.5">
                      <Avatar size="sm">
                        <AvatarFallback>{initials(r.applicant_name)}</AvatarFallback>
                      </Avatar>
                      <div className="min-w-0 flex-1">
                        <p className="truncate text-[0.8125rem] font-medium leading-tight">
                          {r.applicant_name}
                        </p>
                        <p className="truncate text-[0.6875rem] text-muted-foreground">
                          {r.department || "—"}
                        </p>
                      </div>
                      <span
                        className={cn(
                          "rounded-md px-1.5 py-0.5 text-[0.6875rem] font-semibold tabular-nums",
                          (daysWaiting(r.submitted_at) ?? 0) >= 14
                            ? "bg-warning/10 text-warning"
                            : "bg-muted text-muted-foreground"
                        )}
                      >
                        {daysWaiting(r.submitted_at)}d
                      </span>
                    </li>
                  ))}
                </ul>
              )}
            </CardContent>
            {waiting.length > 4 && (
              <CardFooter className="text-[0.75rem] text-muted-foreground">
                +{waiting.length - 4} more in the register below
              </CardFooter>
            )}
          </Card>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Faculty breakdown                                                  */
/* ------------------------------------------------------------------ */

function FacultyBreakdown({ channels }: { channels: { label: string; value: number }[] }) {
  const total = channels.reduce((s, c) => s + c.value, 0)
  const max = Math.max(1, ...channels.map((c) => c.value))
  return (
    <Card hover={false} className="min-w-0">
      <CardHeader>
        <div className="flex items-baseline justify-between">
          <div>
            <CardTitle>By faculty</CardTitle>
            <CardDescription>Applications on file</CardDescription>
          </div>
          <span className="text-[0.6875rem] tabular-nums text-muted-foreground">
            {total} total
          </span>
        </div>
      </CardHeader>
      <CardContent className="flex flex-1 flex-col justify-between gap-3.5">
        {channels.length === 0 && (
          <p className="text-sm text-muted-foreground">Nothing filed yet.</p>
        )}
        {channels.map((c, i) => {
          const share = total ? (c.value / total) * 100 : 0
          return (
            <div key={c.label}>
              <div className="flex items-baseline justify-between gap-2 text-[0.8125rem]">
                <span className="truncate text-foreground/80">{c.label}</span>
                <span className="shrink-0 text-[0.75rem] tabular-nums">
                  {c.value}
                  <span className="ml-1.5 inline-block w-[3.2ch] text-right text-muted-foreground">
                    {Math.round(share)}%
                  </span>
                </span>
              </div>
              <div aria-hidden className="mt-1.5 h-1.5 overflow-hidden rounded-full bg-muted">
                <div
                  className="h-full rounded-full bg-primary"
                  style={{ width: `${(c.value / max) * 100}%`, opacity: 1 - i * 0.12 }}
                />
              </div>
            </div>
          )
        })}
      </CardContent>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/*  Decision dialog — the Head PGSR stamps from the register           */
/* ------------------------------------------------------------------ */

type DecisionMode = "approve" | "return"

function DecisionDialog({
  row,
  mode,
  open,
  onOpenChange,
}: {
  row: DocketRow | null
  mode: DecisionMode
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const router = useRouter()
  const [comment, setComment] = React.useState("")
  const [error, setError] = React.useState<string | null>(null)

  React.useEffect(() => {
    if (open) {
      setComment("")
      setError(null)
    }
  }, [open, row])

  const decide = useMutation({
    mutationFn: () =>
      postDecision(row!.id, {
        stage: "HEAD_PGSR",
        decision: mode === "approve" ? "APPROVED" : "RETURNED",
        comment: mode === "return" ? comment.trim() : undefined,
      }),
    onSuccess: (res) => {
      toast.success(
        res.status === "APPROVED"
          ? "Approved — the appraisal is finalized"
          : "Returned to the applicant for revision"
      )
      router.refresh()
      onOpenChange(false)
    },
    onError: (err) =>
      setError(err instanceof ApiError ? err.message : "Could not record the decision. Try again."),
  })

  const commentOk = comment.trim().length >= 10
  if (!row) return null

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>
            {mode === "approve" ? "Approve this appraisal?" : "Return for revision"}
          </DialogTitle>
          <DialogDescription>
            {row.applicant_name} · {row.framework_title}
            {mode === "approve"
              ? ". Approving at the Head PGSR desk finalizes the file."
              : ". The file goes back to the applicant with your comment."}
          </DialogDescription>
        </DialogHeader>

        {mode === "return" && (
          <div className="space-y-1.5">
            <Textarea
              value={comment}
              onChange={(e) => setComment(e.target.value)}
              placeholder="Tell the applicant what needs to be fixed (required, min 10 characters)…"
              rows={3}
              className="text-sm"
            />
            <p className="text-xs text-muted-foreground">
              {comment.trim().length}/10+ characters
            </p>
          </div>
        )}

        {error && (
          <p className="rounded-lg bg-destructive/10 px-3 py-2 text-sm text-destructive">
            {error}
          </p>
        )}

        <DialogFooter>
          <DialogClose render={<Button variant="outline" type="button" />}>
            Cancel
          </DialogClose>
          <Button
            variant={mode === "return" ? "destructive" : "default"}
            disabled={decide.isPending || (mode === "return" && !commentOk)}
            onClick={() => decide.mutate()}
          >
            {decide.isPending ? (
              <Loader2 className="animate-spin" />
            ) : mode === "approve" ? (
              <CheckCircle2 />
            ) : (
              <Undo2 />
            )}
            {mode === "approve" ? "Approve" : "Return to applicant"}
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Role tracker — where each application sits in the review chain     */
/* ------------------------------------------------------------------ */

function RoleTracker({ row }: { row: DocketRow }) {
  if (row.status === "DRAFT") {
    return <span className="text-[0.6875rem] text-muted-foreground">Not filed</span>
  }
  const done = new Set(row.stages_done)
  const approved = row.status === "APPROVED"
  return (
    <div className="flex items-center" title="Review progress">
      {DESKS.map((d, i) => {
        const isDone = approved || done.has(d.stage)
        const isCurrent =
          row.status === "IN_REVIEW" && !isDone && row.waiting_on === d.stage
        return (
          <React.Fragment key={d.stage}>
            {i > 0 && (
              <span
                aria-hidden
                className={cn(
                  "mx-1 h-px w-4 sm:w-5",
                  isDone ? "bg-stamp" : "bg-ledger"
                )}
              />
            )}
            <span className="group/step relative flex flex-col items-center">
              <span
                aria-hidden
                className={cn(
                  "size-2.5 rounded-full border",
                  isDone && "border-stamp bg-stamp",
                  isCurrent && "border-stamp bg-stamp ring-2 ring-stamp/25",
                  !isDone && !isCurrent && "border-ledger bg-muted"
                )}
              />
              <span
                className={cn(
                  "mt-1 text-[0.5625rem] font-medium tracking-wide",
                  isCurrent ? "text-stamp" : isDone ? "text-foreground/70" : "text-muted-foreground/70"
                )}
              >
                {d.label}
              </span>
            </span>
          </React.Fragment>
        )
      })}
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  Applications table                                                 */
/* ------------------------------------------------------------------ */

const STATUS_PILL: Record<SubmissionStatus, string> = {
  DRAFT: "bg-muted text-muted-foreground",
  IN_REVIEW: "bg-stamp/10 text-stamp",
  RETURNED: "bg-warning/10 text-warning",
  APPROVED: "bg-success/10 text-success",
  SUBMITTED: "bg-stamp/10 text-stamp",
}

type SortKey = "applicant_name" | "status" | "submitted_at"
const PAGE_SIZE = 8

const FILTERS: { id: SubmissionStatus | "all"; label: string }[] = [
  { id: "all", label: "All" },
  { id: "IN_REVIEW", label: "In review" },
  { id: "RETURNED", label: "Returned" },
  { id: "APPROVED", label: "Approved" },
  { id: "DRAFT", label: "Draft" },
]

function ApplicationsTable({
  rows: all,
  onDecide,
}: {
  rows: DocketRow[]
  onDecide: (row: DocketRow, mode: DecisionMode) => void
}) {
  const [filter, setFilter] = useState<SubmissionStatus | "all">("all")
  const [faculty, setFaculty] = useState<string>("all")
  const [q, setQ] = useState("")
  const [sort, setSort] = useState<{ key: SortKey; dir: "asc" | "desc" }>({
    key: "submitted_at",
    dir: "desc",
  })
  const [page, setPage] = useState(0)

  const facultyNames = useMemo(
    () => [...new Set(all.map((r) => r.faculty).filter(Boolean))].sort(),
    [all]
  )

  const rows = useMemo(() => {
    const needle = q.trim().toLowerCase()
    const filtered = all.filter(
      (r) =>
        (filter === "all" || r.status === filter) &&
        (faculty === "all" || r.faculty === faculty) &&
        (!needle ||
          r.applicant_name.toLowerCase().includes(needle) ||
          r.department.toLowerCase().includes(needle) ||
          r.framework_title.toLowerCase().includes(needle))
    )
    const dir = sort.dir === "asc" ? 1 : -1
    return [...filtered].sort((a, b) => {
      const av = a[sort.key] ?? ""
      const bv = b[sort.key] ?? ""
      return String(av).localeCompare(String(bv)) * dir || a.id - b.id
    })
  }, [all, filter, faculty, q, sort])

  const pages = Math.max(1, Math.ceil(rows.length / PAGE_SIZE))
  const current = Math.min(page, pages - 1)
  const visible = rows.slice(current * PAGE_SIZE, current * PAGE_SIZE + PAGE_SIZE)

  const shapeKey = `${filter}|${faculty}|${q}|${sort.key}|${sort.dir}`
  const [lastShape, setLastShape] = useState(shapeKey)
  if (lastShape !== shapeKey) {
    setLastShape(shapeKey)
    setPage(0)
  }

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: all.length }
    for (const r of all) c[r.status] = (c[r.status] ?? 0) + 1
    return c
  }, [all])

  const toggleSort = (key: SortKey) =>
    setSort((s) => ({ key, dir: s.key === key && s.dir === "desc" ? "asc" : "desc" }))

  const header = (key: SortKey, label: string, className?: string) => {
    const isSorted = sort.key === key
    return (
      <th scope="col" aria-sort={isSorted ? (sort.dir === "asc" ? "ascending" : "descending") : "none"} className={cn("px-3 py-0 font-medium", className)}>
        <button
          type="button"
          onClick={() => toggleSort(key)}
          className={cn(
            "inline-flex h-9 cursor-pointer items-center gap-1 rounded-md text-[0.6875rem] uppercase tracking-[0.05em] transition-colors hover:text-foreground",
            isSorted ? "text-foreground" : "text-muted-foreground",
            FOCUS
          )}
        >
          {label}
          <ArrowUpDown
            aria-hidden
            className={cn("size-3", !isSorted && "opacity-40")}
          />
        </button>
      </th>
    )
  }

  return (
    <Card hover={false} className="min-w-0">
      <CardHeader>
        <div className="flex flex-wrap items-center justify-between gap-3">
          <div className="flex items-baseline gap-2">
            <CardTitle>Applications</CardTitle>
            <span className="text-[0.6875rem] tabular-nums text-muted-foreground">
              {rows.length}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-2">
            <label className="relative flex items-center">
              <span className="sr-only">Search applications</span>
              <Search aria-hidden className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
              <input
                type="search"
                value={q}
                onChange={(e) => setQ(e.target.value)}
                placeholder="Search applicant, framework…"
                className="h-8 w-52 max-w-full rounded-lg border border-border bg-background pl-8 pr-3 text-xs outline-none placeholder:text-muted-foreground focus-visible:border-stamp focus-visible:ring-2 focus-visible:ring-stamp/25 [&::-webkit-search-cancel-button]:hidden"
              />
            </label>
            {facultyNames.length > 1 && (
              <label className="relative flex items-center">
                <span className="sr-only">Filter by faculty</span>
                <ListFilter aria-hidden className="pointer-events-none absolute left-2.5 size-3.5 text-muted-foreground" />
                <select
                  value={faculty}
                  onChange={(e) => setFaculty(e.target.value)}
                  className="h-8 max-w-[180px] cursor-pointer appearance-none rounded-lg border border-border bg-background pl-8 pr-6 text-xs outline-none focus-visible:border-stamp focus-visible:ring-2 focus-visible:ring-stamp/25"
                >
                  <option value="all">All faculties</option>
                  {facultyNames.map((f) => (
                    <option key={f} value={f}>
                      {f}
                    </option>
                  ))}
                </select>
              </label>
            )}
          </div>
        </div>
        <div className="mt-1 flex flex-wrap items-center gap-1" role="group" aria-label="Filter by status">
          {FILTERS.map((f) => (
            <button
              key={f.id}
              type="button"
              aria-pressed={filter === f.id}
              onClick={() => setFilter(f.id)}
              className={cn(
                "inline-flex h-7 cursor-pointer items-center gap-1.5 rounded-full border px-2.5 text-[0.75rem] transition-colors",
                filter === f.id
                  ? "border-foreground bg-foreground text-background"
                  : "border-border text-muted-foreground hover:border-foreground/40 hover:text-foreground",
                FOCUS
              )}
            >
              {f.label}
              <span
                className={cn(
                  "text-[0.6875rem] tabular-nums",
                  filter === f.id ? "text-background/70" : "text-muted-foreground"
                )}
              >
                {counts[f.id] ?? 0}
              </span>
            </button>
          ))}
        </div>
      </CardHeader>

      <CardContent className="px-0">
        <div className="overflow-x-auto">
          <table className="w-full border-collapse text-left text-[0.8125rem]">
            <caption className="sr-only">Applications in the appraisal pipeline</caption>
            <thead>
              <tr className="border-y border-border bg-muted/50">
                {header("applicant_name", "Applicant", "pl-5")}
                <th scope="col" className="hidden px-3 font-medium lg:table-cell">
                  <span className="inline-flex h-9 items-center text-[0.6875rem] uppercase tracking-[0.05em] text-muted-foreground">
                    Faculty / Dept
                  </span>
                </th>
                <th scope="col" className="hidden px-3 font-medium md:table-cell">
                  <span className="inline-flex h-9 items-center text-[0.6875rem] uppercase tracking-[0.05em] text-muted-foreground">
                    Review progress
                  </span>
                </th>
                {header("status", "Status")}
                {header("submitted_at", "Filed", "text-right [&>button]:flex-row-reverse")}
                <th scope="col" className="w-10 px-3 pr-5" />
              </tr>
            </thead>
            <tbody>
              {visible.map((r) => {
                const days = daysWaiting(r.submitted_at)
                const reviewable =
                  r.status === "IN_REVIEW" && r.waiting_on === "HEAD_PGSR"
                return (
                  <tr
                    key={r.id}
                    className="border-b border-border transition-colors last:border-0 hover:bg-muted/40"
                  >
                    <td className="px-3 py-3 pl-5">
                      <div className="flex items-center gap-2.5">
                        <Avatar size="sm">
                          <AvatarFallback>{initials(r.applicant_name)}</AvatarFallback>
                        </Avatar>
                        <div className="min-w-0">
                          <p className="truncate text-[0.8125rem] font-medium leading-tight">
                            {r.applicant_name}
                            {r.no_reviewer_assigned && (
                              <AlertTriangle
                                size={11}
                                aria-label="No reviewer assigned"
                                className="ml-1.5 inline text-warning"
                              />
                            )}
                          </p>
                          <p className="truncate text-[0.6875rem] text-muted-foreground">
                            {r.framework_title}
                            {r.review_round > 1 ? ` · round ${r.review_round}` : ""}
                          </p>
                        </div>
                      </div>
                    </td>
                    <td className="hidden px-3 py-3 lg:table-cell">
                      <p className="truncate text-[0.75rem] text-foreground/80">{r.faculty || "—"}</p>
                      <p className="truncate text-[0.6875rem] text-muted-foreground">{r.department || "—"}</p>
                    </td>
                    <td className="hidden px-3 py-3 md:table-cell">
                      <RoleTracker row={r} />
                    </td>
                    <td className="px-3 py-3">
                      <span
                        className={cn(
                          "inline-flex items-center rounded-full px-2 py-0.5 text-[0.6875rem] font-medium",
                          STATUS_PILL[r.status]
                        )}
                      >
                        {submissionStatusLabel(r.status, r.waiting_on)}
                      </span>
                    </td>
                    <td className="whitespace-nowrap px-3 py-3 text-right">
                      <p className="text-[0.8125rem] tabular-nums">{formatDate(r.submitted_at)}</p>
                      {r.status === "IN_REVIEW" && days !== null && (
                        <p className="text-[0.625rem] text-muted-foreground">{days}d waiting</p>
                      )}
                    </td>
                    <td className="px-3 py-3 pr-5 text-right">
                      <DropdownMenu>
                        <DropdownMenuTrigger
                          aria-label={`Actions for ${r.applicant_name}`}
                          className={cn(
                            "inline-flex size-7 cursor-pointer items-center justify-center rounded-md text-muted-foreground transition-colors hover:bg-muted hover:text-foreground",
                            FOCUS
                          )}
                        >
                          <Ellipsis className="size-4" aria-hidden />
                        </DropdownMenuTrigger>
                        <DropdownMenuContent align="end" className="w-44">
                          <DropdownMenuGroup>
                            <DropdownMenuLabel>Application</DropdownMenuLabel>
                            {reviewable ? (
                              <DropdownMenuItem
                                render={<Link href={`/reviews/${r.id}`} />}
                              >
                                <ClipboardCheck aria-hidden />
                                Open review
                              </DropdownMenuItem>
                            ) : (
                              <DropdownMenuItem disabled>
                                <ClipboardCheck aria-hidden />
                                Open review
                              </DropdownMenuItem>
                            )}
                            <DropdownMenuItem render={<Link href="/submissions" />}>
                              <Eye aria-hidden />
                              View in pipeline
                            </DropdownMenuItem>
                          </DropdownMenuGroup>
                          {reviewable && (
                            <>
                              <DropdownMenuSeparator />
                              <DropdownMenuGroup>
                                <DropdownMenuLabel>Decision — Head PGSR</DropdownMenuLabel>
                                <DropdownMenuItem onClick={() => onDecide(r, "approve")}>
                                  <CheckCircle2 aria-hidden />
                                  Approve
                                </DropdownMenuItem>
                                <DropdownMenuItem onClick={() => onDecide(r, "return")}>
                                  <Undo2 aria-hidden />
                                  Return to applicant
                                </DropdownMenuItem>
                              </DropdownMenuGroup>
                            </>
                          )}
                        </DropdownMenuContent>
                      </DropdownMenu>
                    </td>
                  </tr>
                )
              })}
              {visible.length === 0 && (
                <tr>
                  <td colSpan={6} className="px-5 py-12 text-center">
                    <p className="text-sm font-medium">No applications match</p>
                    <p className="mt-1 text-xs text-muted-foreground">
                      Try another search or clear the filters.
                    </p>
                    <Button
                      variant="outline"
                      size="sm"
                      className="mt-3"
                      onClick={() => {
                        setFilter("all")
                        setFaculty("all")
                        setQ("")
                      }}
                    >
                      Clear filters
                    </Button>
                  </td>
                </tr>
              )}
            </tbody>
          </table>
        </div>
      </CardContent>

      <CardFooter className="justify-between text-[0.75rem] text-muted-foreground">
        <span className="tabular-nums">
          {rows.length === 0
            ? "0 results"
            : `${current * PAGE_SIZE + 1}–${Math.min(rows.length, (current + 1) * PAGE_SIZE)} of ${rows.length}`}
        </span>
        <div className="flex items-center gap-1">
          <button
            type="button"
            aria-label="Previous page"
            disabled={current === 0}
            onClick={() => setPage(current - 1)}
            className={cn(
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40",
              FOCUS
            )}
          >
            <ChevronLeft className="size-3.5" aria-hidden />
          </button>
          <span className="min-w-[4.5ch] text-center tabular-nums" aria-live="polite">
            <span className="sr-only">Page </span>
            {current + 1}/{pages}
          </span>
          <button
            type="button"
            aria-label="Next page"
            disabled={current >= pages - 1}
            onClick={() => setPage(current + 1)}
            className={cn(
              "inline-flex size-7 cursor-pointer items-center justify-center rounded-md border border-border text-foreground transition-colors hover:bg-muted disabled:cursor-not-allowed disabled:opacity-40",
              FOCUS
            )}
          >
            <ChevronRight className="size-3.5" aria-hidden />
          </button>
        </div>
      </CardFooter>
    </Card>
  )
}

/* ------------------------------------------------------------------ */
/*  Root                                                               */
/* ------------------------------------------------------------------ */

export function DocketDashboard({ data }: { data: DocketData }) {
  const [range, setRange] = useState<Range>("12m")
  const [decisionTarget, setDecisionTarget] = useState<{
    row: DocketRow
    mode: DecisionMode
  } | null>(null)

  const months = useMemo(
    () => data.series.slice(range === "3m" ? -3 : range === "6m" ? -6 : 0),
    [data.series, range]
  )

  return (
    <div className="space-y-4">
      <Tabs defaultValue="overview" className="gap-4">
        <div className="flex flex-wrap items-center justify-between gap-3">
          <TabsList aria-label="Dashboard view">
            <TabsTrigger value="overview" className="px-3">
              Overview
            </TabsTrigger>
            <TabsTrigger value="desks" className="px-3">
              Desks
            </TabsTrigger>
          </TabsList>
          <RangeControl value={range} onChange={setRange} />
        </div>

        <TabsContent value="overview" className="space-y-3">
          <KpiCards data={data} months={months} />
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <ActivityChart months={months} />
            <DeskQueue data={data} />
          </div>
        </TabsContent>

        <TabsContent value="desks" className="space-y-3">
          <KpiCards data={data} months={months} />
          <DeskBoard data={data} />
          <div className="grid grid-cols-1 gap-3 xl:grid-cols-[minmax(0,2fr)_minmax(0,1fr)]">
            <FacultyBreakdown channels={data.byFaculty} />
            <DeskQueue data={data} />
          </div>
        </TabsContent>
      </Tabs>

      <ApplicationsTable
        rows={data.rows}
        onDecide={(row, mode) => setDecisionTarget({ row, mode })}
      />

      <DecisionDialog
        row={decisionTarget?.row ?? null}
        mode={decisionTarget?.mode ?? "approve"}
        open={decisionTarget !== null}
        onOpenChange={(open) => !open && setDecisionTarget(null)}
      />
    </div>
  )
}
