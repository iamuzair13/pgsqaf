"use client"

import * as React from "react"
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query"
import { useSession } from "next-auth/react"
import {
  AlertTriangle,
  ChevronLeft,
  ChevronRight,
  RouteIcon,
  Search,
} from "lucide-react"
import { toast } from "sonner"
import { apiClient, ApiError } from "@/lib/api"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Dialog,
  DialogContent,
  DialogHeader,
  DialogTitle,
  DialogDescription,
  DialogFooter,
  DialogClose,
} from "@/components/ui/dialog"
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select"
import {
  REVIEW_STAGES,
  STAGE_LABEL,
  type ReviewStage,
  type SubmissionStatus,
} from "@/types/workflow"
import type { Faculty, Department } from "@/types"
import { StageBadge } from "@/libraries/components/reviews/StageBadge"
import { EmptyState, ErrorState, RetryButton } from "@/libraries/components/faculty/states"

const PAGE_SIZE = 20

/* ------------------------------------------------------------------ */
/*  Wire types                                                         */
/* ------------------------------------------------------------------ */

interface PipelineRow {
  id: number
  erp_id: string
  applicant_name: string
  applicant_email: string
  faculty: string
  department: string
  program: string
  faculty_id: number | null
  department_id: number | null
  framework_id: number
  framework_title: string
  status: SubmissionStatus
  waiting_on: ReviewStage | null
  review_round: number
  progress: number
  total_score: number | null
  submitted_at: string | null
  updated_at: string
  no_reviewer_assigned: boolean
}

interface PipelineResult {
  data: PipelineRow[]
  page: number
  pageSize: number
  total: number
}

const STATUSES: { value: SubmissionStatus | ""; label: string }[] = [
  { value: "", label: "All" },
  { value: "IN_REVIEW", label: "In review" },
  { value: "RETURNED", label: "Returned" },
  { value: "APPROVED", label: "Approved" },
  { value: "DRAFT", label: "Draft" },
]

function formatDate(value: string | null) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

function fetchPipeline(params: URLSearchParams) {
  return apiClient<PipelineResult>(`/api/submissions?${params}`)
}

/* ------------------------------------------------------------------ */
/*  Routing-fix dialog (SUPER_ADMIN only, §15.4)                       */
/* ------------------------------------------------------------------ */

function RoutingDialog({
  row,
  open,
  onOpenChange,
}: {
  row: PipelineRow | null
  open: boolean
  onOpenChange: (open: boolean) => void
}) {
  const qc = useQueryClient()
  const [facultyId, setFacultyId] = React.useState<number | null>(null)
  const [departmentId, setDepartmentId] = React.useState<number | null>(null)

  const faculties = useQuery({
    queryKey: ["org", "faculties"],
    queryFn: () => apiClient<Faculty[]>("/api/faculties"),
    enabled: open,
  })
  const departments = useQuery({
    queryKey: ["org", "departments", facultyId],
    queryFn: () =>
      apiClient<Department[]>(
        `/api/departments${facultyId ? `?faculty_id=${facultyId}` : ""}`
      ),
    enabled: open,
  })

  React.useEffect(() => {
    if (open && row) {
      setFacultyId(row.faculty_id)
      setDepartmentId(row.department_id)
    }
  }, [open, row])

  const save = useMutation({
    mutationFn: () =>
      apiClient(`/api/submissions/${row!.id}/routing`, {
        method: "PATCH",
        headers: { "Content-Type": "application/json" },
        body: JSON.stringify({ faculty_id: facultyId, department_id: departmentId }),
      }),
    onSuccess: () => {
      toast.success("Routing updated")
      qc.invalidateQueries({ queryKey: ["pipeline"] })
      onOpenChange(false)
    },
    onError: (err) =>
      toast.error(err instanceof ApiError ? err.message : "Failed to update routing"),
  })

  if (!row) return null
  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>Fix review routing</DialogTitle>
          <DialogDescription>
            {row.applicant_name} · {row.framework_title}. Sets the faculty and
            department ids the review chain uses — status and history are
            untouched.
          </DialogDescription>
        </DialogHeader>
        <div className="space-y-4">
          <p className="rounded-lg bg-muted/50 px-3 py-2 text-xs text-muted-foreground">
            Snapshot values: “{row.department || "—"}” · “{row.faculty || "—"}”
          </p>
          <div className="space-y-1.5">
            <Label>Faculty</Label>
            <Select
              value={facultyId ? String(facultyId) : undefined}
              onValueChange={(v) => {
                setFacultyId(v ? Number(v) : null)
                setDepartmentId(null)
              }}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select faculty" />
              </SelectTrigger>
              <SelectContent>
                {(faculties.data ?? []).map((f) => (
                  <SelectItem key={f.id} value={String(f.id)}>
                    {f.name}
                  </SelectItem>
                ))}
              </SelectContent>
            </Select>
          </div>
          <div className="space-y-1.5">
            <Label>Department</Label>
            <Select
              value={departmentId ? String(departmentId) : undefined}
              onValueChange={(v) => setDepartmentId(v ? Number(v) : null)}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="Select department" />
              </SelectTrigger>
              <SelectContent>
                {(departments.data ?? [])
                  .filter((d) => !facultyId || Number(d.faculty_id) === facultyId)
                  .map((d) => (
                    <SelectItem key={d.id} value={String(d.id)}>
                      {d.name}
                    </SelectItem>
                  ))}
              </SelectContent>
            </Select>
          </div>
          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>
              Cancel
            </DialogClose>
            <Button onClick={() => save.mutate()} disabled={save.isPending}>
              Save routing
            </Button>
          </DialogFooter>
        </div>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Pipeline table (§16.6)                                             */
/* ------------------------------------------------------------------ */

export function PipelineTable() {
  const { data: session } = useSession()
  const isSuper = (session?.user as { role?: string } | undefined)?.role === "SUPER_ADMIN"

  const [status, setStatus] = React.useState<SubmissionStatus | "">("")
  const [stage, setStage] = React.useState<ReviewStage | "">("")
  const [facultyId, setFacultyId] = React.useState<number | null>(null)
  const [search, setSearch] = React.useState("")
  const [q, setQ] = React.useState("")
  const [page, setPage] = React.useState(1)
  const [routingRow, setRoutingRow] = React.useState<PipelineRow | null>(null)

  React.useEffect(() => {
    const t = setTimeout(() => {
      setQ(search)
      setPage(1)
    }, 300)
    return () => clearTimeout(t)
  }, [search])

  const params = React.useMemo(() => {
    const p = new URLSearchParams()
    if (status) p.set("status", status)
    if (stage) p.set("stage", stage)
    if (facultyId) p.set("faculty_id", String(facultyId))
    if (q) p.set("q", q)
    p.set("page", String(page))
    p.set("pageSize", String(PAGE_SIZE))
    return p
  }, [status, stage, facultyId, q, page])

  const pipeline = useQuery({
    queryKey: ["pipeline", params.toString()],
    queryFn: () => fetchPipeline(params),
  })

  const faculties = useQuery({
    queryKey: ["org", "faculties"],
    queryFn: () => apiClient<Faculty[]>("/api/faculties"),
  })

  const total = pipeline.data?.total ?? 0
  const totalPages = Math.max(1, Math.ceil(total / PAGE_SIZE))

  return (
    <div className="space-y-4">
      {/* Filters */}
      <div className="flex flex-wrap items-center gap-2">
        <div className="flex rounded-lg border border-ledger p-0.5">
          {STATUSES.map((s) => (
            <button
              key={s.value || "all"}
              onClick={() => {
                setStatus(s.value)
                setPage(1)
              }}
              className={cn(
                "rounded-md px-3 py-1.5 text-xs font-medium transition-colors",
                status === s.value
                  ? "bg-primary/10 text-primary"
                  : "text-muted-foreground hover:text-foreground"
              )}
            >
              {s.label}
            </button>
          ))}
        </div>

        <select
          value={stage}
          onChange={(e) => {
            setStage(e.target.value as ReviewStage | "")
            setPage(1)
          }}
          className="h-9 rounded-md border border-ledger bg-paper px-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-stamp/25"
        >
          <option value="">Any stage</option>
          {REVIEW_STAGES.map((s) => (
            <option key={s} value={s}>
              Waiting for {STAGE_LABEL[s]}
            </option>
          ))}
        </select>

        <select
          value={facultyId ?? ""}
          onChange={(e) => {
            setFacultyId(e.target.value ? Number(e.target.value) : null)
            setPage(1)
          }}
          className="h-9 rounded-md border border-ledger bg-paper px-2.5 text-xs text-ink focus:outline-none focus:ring-2 focus:ring-stamp/25"
        >
          <option value="">Any faculty</option>
          {(faculties.data ?? []).map((f) => (
            <option key={f.id} value={f.id}>
              {f.name}
            </option>
          ))}
        </select>

        <div className="relative ml-auto max-w-xs flex-1">
          <Search
            size={14}
            className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground"
          />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search applicant, dept, framework..."
            className="pl-8"
          />
        </div>
      </div>

      {/* Table */}
      {pipeline.isLoading ? (
        <div className="space-y-2">
          {Array.from({ length: 6 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : pipeline.isError ? (
        <ErrorState
          title="Couldn't load the pipeline"
          help={pipeline.error instanceof Error ? pipeline.error.message : undefined}
          action={<RetryButton onClick={() => void pipeline.refetch()} />}
        />
      ) : !pipeline.data?.data.length ? (
        <EmptyState
          title="No submissions match"
          help="Adjust the filters or check back once supervisors submit appraisals."
        />
      ) : (
        <div className="overflow-x-auto rounded-xl border border-ledger/70">
          <table className="w-full text-sm">
            <thead>
              <tr className="border-b border-ledger/60 bg-muted/30 text-left">
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Applicant</th>
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Department</th>
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Framework</th>
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Status</th>
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Score</th>
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Submitted</th>
                <th className="px-4 py-2.5 text-[0.6875rem] font-semibold uppercase tracking-widest text-muted-foreground">Updated</th>
                {isSuper && <th className="w-10 px-2 py-2.5"></th>}
              </tr>
            </thead>
            <tbody className="divide-y divide-ledger/60/60">
              {pipeline.data.data.map((row) => (
                <tr key={row.id} className="transition-colors hover:bg-muted/30">
                  <td className="px-4 py-3">
                    <p className="font-medium">{row.applicant_name}</p>
                    <p className="text-xs text-muted-foreground">{row.applicant_email}</p>
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {row.department || "—"}
                  </td>
                  <td className="px-4 py-3 text-muted-foreground">
                    {row.framework_title}
                    {row.review_round > 1 && (
                      <span className="ml-1.5 text-[0.625rem]">· round {row.review_round}</span>
                    )}
                  </td>
                  <td className="px-4 py-3">
                    <div className="flex items-center gap-1.5">
                      <StageBadge status={row.status} stage={row.waiting_on} />
                      {row.no_reviewer_assigned && (
                        <span
                          title="No active reviewer is assigned for this stage — routing or assignments need attention"
                          className="text-warning"
                        >
                          <AlertTriangle size={13} />
                        </span>
                      )}
                    </div>
                  </td>
                  <td className="px-4 py-3 tabular-nums">
                    {row.total_score !== null ? `${Math.round(row.total_score)}/100` : "—"}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {formatDate(row.submitted_at)}
                  </td>
                  <td className="px-4 py-3 text-xs text-muted-foreground">
                    {formatDate(row.updated_at)}
                  </td>
                  {isSuper && (
                    <td className="px-2 py-3">
                      <Button
                        variant="ghost"
                        size="icon-sm"
                        aria-label="Fix routing"
                        onClick={() => setRoutingRow(row)}
                      >
                        <RouteIcon size={14} />
                      </Button>
                    </td>
                  )}
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      {/* Pagination */}
      {totalPages > 1 && (
        <div className="flex items-center justify-between text-xs text-muted-foreground">
          <span>
            Page {page} of {totalPages} · {total} submissions
          </span>
          <div className="flex gap-2">
            <Button variant="outline" size="sm" disabled={page <= 1} onClick={() => setPage((p) => p - 1)}>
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

      <RoutingDialog
        row={routingRow}
        open={routingRow !== null}
        onOpenChange={(open) => !open && setRoutingRow(null)}
      />
    </div>
  )
}
