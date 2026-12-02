"use client"

import * as React from "react"
import Link from "next/link"
import { useRouter } from "next/navigation"
import { motion } from "framer-motion"
import { useSession } from "next-auth/react"
import {
  BookOpen,
  Building2,
  Briefcase,
  CalendarDays,
  ChevronRight,
  ClipboardCheck,
  IdCard,
  KeyRound,
  Landmark,
  Mail,
  Phone,
  Play,
  ShieldCheck,
  Stamp,
  Trash2,
  UserCheck,
} from "lucide-react"
import { toast } from "sonner"
import type { EmpProfile, SubmissionSummary } from "@/types"
import { STAGE_LABEL, type ReviewerRole } from "@/types/workflow"
import { Button } from "@/components/ui/button"
import { Progress } from "@/components/ui/progress"
import { Skeleton } from "@/components/ui/skeleton"
import { fadeUp, stagger } from "@/lib/motion"
import { StageBadge } from "@/libraries/components/reviews/StageBadge"
import {
  useAssignedFrameworks,
  useDeleteDraft,
  useProfile,
  useStartSubmission,
} from "./hooks"
import { EmptyState, ErrorState, RetryButton } from "./states"

function formatDate(value: string | null | undefined) {
  if (!value) return "—"
  return new Date(value).toLocaleDateString("en-GB", {
    day: "2-digit",
    month: "short",
    year: "numeric",
  })
}

/** SAP stores employment status as a code — "1" is active. */
function employmentStatusLabel(code: string) {
  if (!code) return ""
  return code === "1" ? "Active" : code
}

const ROLE_LABEL: Record<string, string> = {
  FACULTY: "Faculty",
  HOD: "Head of Department",
  FACULTY_DEAN: "Faculty Dean",
  SUPER_ADMIN: "Head PGSR",
}

/* ------------------------------------------------------------------ */
/*  Field — one ledger row of a record                                 */
/* ------------------------------------------------------------------ */

function Field({
  icon: Icon,
  label,
  value,
}: {
  icon: React.ComponentType<{ size?: number | string; className?: string }>
  label: string
  value: string | null | undefined
}) {
  if (!value) return null
  return (
    <div className="flex items-start gap-2.5">
      <Icon size={14} className="mt-0.5 shrink-0 text-muted-foreground/70" />
      <div className="min-w-0">
        <p className="text-[0.6875rem] text-muted-foreground leading-none">{label}</p>
        <p className="mt-1 text-sm font-medium leading-snug break-words">{value}</p>
      </div>
    </div>
  )
}

/* ------------------------------------------------------------------ */
/*  University record — every field of the SAP employee row            */
/* ------------------------------------------------------------------ */

function UniversityRecord({ profile }: { profile: EmpProfile }) {
  return (
    <motion.section variants={fadeUp} className="space-y-5">
      <div>
        <div className="flex items-center gap-2 text-muted-foreground">
          <Stamp size={13} />
          <p className="text-[0.6875rem]">University record — verified against SAP</p>
        </div>
        <div className="mt-3 grid grid-cols-1 gap-x-8 gap-y-4 sm:grid-cols-2">
          <Field icon={IdCard} label="Employee no." value={profile.emp_no} />
          <Field icon={UserCheck} label="Full name" value={profile.name} />
          <Field icon={Mail} label="Email" value={profile.email} />
          <Field icon={Phone} label="Mobile" value={profile.mobile} />
          <Field icon={Briefcase} label="Designation" value={profile.designation} />
          <Field icon={Building2} label="Department" value={profile.department} />
          <Field icon={Landmark} label="Faculty" value={profile.faculty} />
          <Field icon={Building2} label="Campus" value={profile.campus} />
          <Field
            icon={ShieldCheck}
            label="Employment status"
            value={employmentStatusLabel(profile.employment_status)}
          />
          <Field icon={KeyRound} label="Record key (erp_id)" value={profile.erp_id} />
        </div>
      </div>
    </motion.section>
  )
}

/* ------------------------------------------------------------------ */
/*  Portal account — the internal users row + reviewer assignments     */
/* ------------------------------------------------------------------ */

function scopeLabel(role: ReviewerRole) {
  if (role.stage === "HEAD_PGSR") return "University-wide"
  if (role.stage === "DEAN") return role.faculty_name ?? `Faculty #${role.faculty_id}`
  return role.department_name ?? `Department #${role.department_id}`
}

function PortalAccount({
  account,
  reviewerRoles,
}: {
  account: { role: string; status: boolean; created_at: string } | null
  reviewerRoles: ReviewerRole[]
}) {
  return (
    <motion.section
      variants={fadeUp}
      className="space-y-4 border border-ledger/70 p-4 sm:p-5"
    >
      <div className="flex items-center gap-2 text-muted-foreground">
        <KeyRound size={13} />
        <p className="text-[0.6875rem]">Portal account — this system</p>
      </div>

      <div className="space-y-3">
        <Field
          icon={ShieldCheck}
          label="Role"
          value={account ? (ROLE_LABEL[account.role] ?? account.role) : "Faculty"}
        />
        <Field
          icon={UserCheck}
          label="Account status"
          value={account ? (account.status ? "Active" : "Deactivated") : "—"}
        />
        <Field
          icon={CalendarDays}
          label="Account since"
          value={account ? formatDate(account.created_at) : "—"}
        />
      </div>

      {reviewerRoles.length > 0 && (
        <div className="border-t border-ledger/60 pt-4">
          <div className="flex items-center gap-2 text-muted-foreground">
            <ClipboardCheck size={13} />
            <p className="text-[0.6875rem]">Reviewer assignments</p>
          </div>
          <ul className="mt-3 space-y-2">
            {reviewerRoles.map((r, i) => (
              <li key={i} className="flex items-baseline justify-between gap-3">
                <span className="text-sm font-medium">{STAGE_LABEL[r.stage]}</span>
                <span className="truncate text-right text-xs text-muted-foreground">
                  {scopeLabel(r)}
                </span>
              </li>
            ))}
          </ul>
        </div>
      )}
    </motion.section>
  )
}

/* ------------------------------------------------------------------ */
/*  Identity header                                                    */
/* ------------------------------------------------------------------ */

function IdentityHeader({
  name,
  subtitle,
  verified,
}: {
  name: string
  subtitle: string
  verified: boolean
}) {
  return (
    <motion.section variants={fadeUp}>
      <div className="border-b border-ledger pb-5">
        <p className="text-xs text-muted-foreground">
          Appraisal file{verified ? " — verified against SAP" : ""}
        </p>
        <h1 className="register-title mt-1 text-3xl leading-tight">{name}</h1>
        <p className="mt-1 text-sm text-muted-foreground">{subtitle}</p>
      </div>
    </motion.section>
  )
}

/* ------------------------------------------------------------------ */
/*  Stats strip — plain figures, not identical cards                   */
/* ------------------------------------------------------------------ */

function StatsStrip({ submissions }: { submissions: SubmissionSummary[] }) {
  const inReview = submissions.filter((s) => s.status === "IN_REVIEW" || s.status === "SUBMITTED").length
  const returned = submissions.filter((s) => s.status === "RETURNED").length
  const approved = submissions.filter((s) => s.status === "APPROVED").length
  const scores = submissions
    .filter((s) => s.status !== "DRAFT" && s.total_score !== null)
    .map((s) => s.total_score as number)
  const latest = scores.length ? Math.round(scores[scores.length - 1]) : null

  const stats: { label: string; value: string }[] = [
    { label: "Appraisals started", value: String(submissions.length) },
    { label: "In review", value: String(inReview) },
    { label: "Returned", value: String(returned) },
    { label: "Approved", value: String(approved) },
    { label: "Latest score", value: latest === null ? "—" : `${latest}/100` },
  ]

  return (
    <motion.div variants={fadeUp} className="flex flex-wrap gap-x-10 gap-y-3 border-b border-ledger pb-5">
      {stats.map((s) => (
        <div key={s.label}>
          <p className="register-title text-2xl leading-none tabular-nums text-stamp">
            {s.value}
          </p>
          <p className="mt-1 text-[0.6875rem] text-muted-foreground">{s.label}</p>
        </div>
      ))}
    </motion.div>
  )
}

/* ------------------------------------------------------------------ */
/*  Dashboard                                                          */
/* ------------------------------------------------------------------ */

export function FacultyDashboard() {
  const router = useRouter()
  const { data: session } = useSession()
  const profile = useProfile()
  const frameworks = useAssignedFrameworks()
  const start = useStartSubmission()
  const deleteDraft = useDeleteDraft()
  const [busyId, setBusyId] = React.useState<number | null>(null)

  if (profile.isLoading) {
    return (
      <div className="space-y-6">
        <Skeleton className="h-8 w-64" />
        <Skeleton className="h-32 w-full" />
        <Skeleton className="h-40 w-full" />
      </div>
    )
  }

  if (profile.isError || !profile.data) {
    return (
      <ErrorState
        title="Unable to load your profile"
        help={profile.error instanceof Error ? profile.error.message : "Check your connection, then try again."}
        action={<RetryButton onClick={() => void profile.refetch()} />}
      />
    )
  }

  const { profile: identity, account, submissions, reviewer_roles } = profile.data

  async function begin(frameworkId: number) {
    setBusyId(frameworkId)
    try {
      const res = await start.mutateAsync(frameworkId)
      if (res.existing) toast.info("Your existing draft has been opened")
      router.push(`/profile/submissions/${res.id}`)
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to start appraisal")
      setBusyId(null)
    }
  }

  async function removeDraft(id: number) {
    if (!window.confirm("Delete this draft and all of its saved answers?")) return
    setBusyId(id)
    try {
      await deleteDraft.mutateAsync(id)
      toast.success("Draft deleted")
    } catch (err) {
      toast.error(err instanceof Error ? err.message : "Failed to delete draft")
    } finally {
      setBusyId(null)
    }
  }

  return (
    <motion.div variants={stagger(0.07)} initial="hidden" animate="show" className="space-y-8">
      <IdentityHeader
        name={identity?.name ?? session?.user?.name ?? "My Applications"}
        subtitle={
          identity
            ? `${identity.designation}${identity.department ? ` · ${identity.department}` : ""}`
            : `${ROLE_LABEL[(session?.user as { role?: string })?.role ?? ""] ?? "Signed in"} account`
        }
        verified={Boolean(identity)}
      />

      {/* The two halves of identity: SAP record vs portal account */}
      <div className="grid grid-cols-1 gap-8 lg:grid-cols-[1fr_300px]">
        {identity ? (
          <UniversityRecord profile={identity} />
        ) : (
          <motion.section variants={fadeUp} className="space-y-4">
            <div className="flex items-center gap-2 text-muted-foreground">
              <Stamp size={13} />
              <p className="text-[0.6875rem]">University record</p>
            </div>
            <p className="text-sm text-muted-foreground leading-relaxed max-w-md">
              No matching employee record was found in the SAP register for
              this account. Details appear here automatically once your
              university email is present in the employee register.
            </p>
            <Field
              icon={Mail}
              label="Signed-in email"
              value={session?.user?.email}
            />
          </motion.section>
        )}
        <PortalAccount account={account} reviewerRoles={reviewer_roles} />
      </div>

      <StatsStrip submissions={submissions} />

      {/* Your appraisals — the ledger of your own dossier */}
      <motion.section variants={fadeUp} className="space-y-3">
        <h2 className="register-title text-lg">Your appraisals</h2>
        {submissions.length === 0 ? (
          <EmptyState
            title="No appraisals yet"
            help="Pick a framework below to start your first appraisal."
          />
        ) : (
          <ul className="divide-y divide-ledger/60 border-t border-b border-ledger">
            {submissions.map((s) => (
              <li key={s.id} className="flex items-center gap-4 px-4 py-3">
                <div className="min-w-0 flex-1">
                  <div className="flex items-center gap-2">
                    <p className="text-sm font-medium truncate">
                      {s.framework_title}
                      <span className="ml-2 text-xs font-normal text-muted-foreground">
                        v{s.framework_version}
                      </span>
                    </p>
                    <StageBadge status={s.status} stage={s.current_stage} />
                  </div>
                  <div className="mt-1.5 flex items-center gap-3">
                    <Progress value={s.progress} className="h-1.5 w-36" />
                    <span className="text-[0.6875rem] tabular-nums text-muted-foreground">
                      {s.answered_count}/{s.indicator_count} answered · {s.progress}%
                      {s.submitted_at
                        ? ` · submitted ${formatDate(s.submitted_at)}`
                        : ` · started ${formatDate(s.created_at)} · last saved ${formatDate(s.updated_at)}`}
                      {s.total_score !== null && ` · score ${Math.round(s.total_score)}/100`}
                    </span>
                  </div>
                </div>
                <div className="flex items-center gap-2">
                  {s.status === "DRAFT" && (
                    <Button
                      variant="ghost"
                      size="icon"
                      aria-label="Delete draft"
                      disabled={busyId === s.id}
                      onClick={() => void removeDraft(s.id)}
                    >
                      <Trash2 size={14} />
                    </Button>
                  )}
                  <Button
                    variant={s.status === "DRAFT" || s.status === "RETURNED" ? "default" : "outline"}
                    size="sm"
                    nativeButton={false}
                    render={<Link href={`/profile/submissions/${s.id}`} />}
                  >
                    {s.status === "DRAFT"
                      ? "Continue"
                      : s.status === "RETURNED"
                        ? "Revise"
                        : s.status === "APPROVED"
                          ? "View result"
                          : "Track"}
                    <ChevronRight size={14} className="ml-1" />
                  </Button>
                </div>
              </li>
            ))}
          </ul>
        )}
      </motion.section>

      {/* Start a new appraisal */}
      <motion.section variants={fadeUp} className="space-y-3">
        <h2 className="register-title text-lg">Start a new appraisal</h2>
        {frameworks.isLoading ? (
          <Skeleton className="h-28 w-full" />
        ) : frameworks.isError ? (
          <ErrorState
            title="Couldn't load available frameworks"
            action={<RetryButton onClick={() => void frameworks.refetch()} />}
          />
        ) : !frameworks.data?.length ? (
          <EmptyState
            title="Nothing assigned to you yet"
            help="Frameworks appear here when one is published for your program or organization-wide."
          />
        ) : (
          <ul className="divide-y divide-ledger/60 border-t border-b border-ledger">
            {frameworks.data.map((f) => (
              <li key={f.id} className="flex items-center gap-4 px-4 py-3">
                <BookOpen size={16} className="text-muted-foreground shrink-0" />
                <div className="min-w-0 flex-1">
                  <p className="text-sm font-medium truncate">
                    {f.title}
                    <span className="ml-2 text-xs font-normal text-muted-foreground">v{f.version}</span>
                  </p>
                  <p className="text-xs text-muted-foreground truncate">
                    {f.criteria_count} criteria · {f.indicator_count} indicators
                  </p>
                </div>
                <Button size="sm" disabled={busyId !== null} onClick={() => void begin(f.id)}>
                  <Play size={13} className="mr-1.5" />
                  {busyId === f.id ? "Opening…" : "Start"}
                </Button>
              </li>
            ))}
          </ul>
        )}
      </motion.section>
    </motion.div>
  )
}
