import { query } from "@/lib/db"
import { fetchSapEmployee } from "@/lib/sap"
import { withMember } from "@/server/http/handler"
import { ok } from "@/server/http/response"
import { listActiveByEmail } from "@/server/repos/reviewers.repo"
import type { EmpProfile } from "@/types"

const TAG = "api/profile"

export const GET = withMember(TAG, async ({ session, email }) => {
  const erpId = email.toLowerCase()

  // The internal account row — the DB side of identity (role + status +
  // since-when) plus the cached SAP snapshot written at sign-in.
  const accountRows = await query<{
    role: string;
    status: boolean;
    created_at: string;
    sap_emp_no: string | null;
    sap_designation: string | null;
    sap_department: string | null;
    sap_faculty: string | null;
    sap_campus: string | null;
    sap_mobile: string | null;
    sap_employment_status: string | null;
    sap_synced_at: string | null;
  }>(
    `SELECT role, status, created_at,
            sap_emp_no, sap_designation, sap_department, sap_faculty,
            sap_campus, sap_mobile, sap_employment_status, sap_synced_at
     FROM users WHERE email = $1 LIMIT 1`,
    [erpId]
  )
  const accountRow = accountRows[0]
  const account = accountRow
    ? {
        role: accountRow.role,
        status: accountRow.status,
        created_at: accountRow.created_at,
      }
    : null

  // University record: live SAP first, then the sign-in snapshot on the
  // users row, so the page still shows it when SAP misses or is down.
  // Admins may have neither — the page renders a session-only block.
  const employee = await fetchSapEmployee(email)

  const profile: EmpProfile | null = employee
    ? {
        erp_id: erpId,
        name: employee.name,
        email: employee.email ?? session.user.email,
        emp_no: employee.empId ?? "",
        designation: employee.designation ?? "",
        department: employee.department ?? "",
        faculty: employee.faculty ?? "",
        campus: employee.campus ?? "",
        mobile: employee.mobile ?? "",
        employment_status: employee.employmentStatus ?? "",
      }
    : accountRow?.sap_synced_at
      ? {
          erp_id: erpId,
          name: session.user.name ?? "",
          email: session.user.email,
          emp_no: accountRow.sap_emp_no ?? "",
          designation: accountRow.sap_designation ?? "",
          department: accountRow.sap_department ?? "",
          faculty: accountRow.sap_faculty ?? "",
          campus: accountRow.sap_campus ?? "",
          mobile: accountRow.sap_mobile ?? "",
          employment_status: accountRow.sap_employment_status ?? "",
        }
      : null

  const submissions = await query(
    `SELECT s.id, s.framework_id, f.title AS framework_title,
            f.version AS framework_version, s.status, s.progress,
            s.total_score, s.submitted_at, s.created_at, s.updated_at,
            COUNT(DISTINCT sa.indicator_id)::int AS answered_count,
            COUNT(DISTINCT i.id)::int AS indicator_count
     FROM submissions s
     JOIN frameworks f ON f.id = s.framework_id
     LEFT JOIN criteria c ON c.framework_id = f.id
     LEFT JOIN indicators i ON i.criteria_id = c.id
     LEFT JOIN submission_answers sa
       ON sa.submission_id = s.id AND sa.indicator_id = i.id AND sa.score IS NOT NULL
     WHERE s.erp_id = $1
     GROUP BY s.id, f.id
     ORDER BY s.updated_at DESC`,
    [erpId]
  )

  // Reviewer capability is a DB assignment, not a role — the sidebar shows
  // the Reviews item only when this is non-empty (§12.4).
  const reviewerAssignments = await listActiveByEmail(erpId)

  // Resolve scope ids to display names so the profile page can show the
  // assignment as "Head of Department — Computer Science" rather than ids.
  const facIds = [
    ...new Set(
      reviewerAssignments
        .map((a) => a.faculty_id)
        .filter((x): x is number => x != null)
    ),
  ]
  const depIds = [
    ...new Set(
      reviewerAssignments
        .map((a) => a.department_id)
        .filter((x): x is number => x != null)
    ),
  ]
  const [facNames, depNames] = await Promise.all([
    facIds.length
      ? query<{ id: number; name: string }>(
          "SELECT id, name FROM faculties WHERE id = ANY($1)",
          [facIds]
        )
      : [],
    depIds.length
      ? query<{ id: number; name: string }>(
          "SELECT id, name FROM departments WHERE id = ANY($1)",
          [depIds]
        )
      : [],
  ])
  // Map keys must be numbers: faculties.id/departments.id are BIGINT
  // (pg → string) while users.*_id are INTEGER (pg → number).
  const facMap = new Map(facNames.map((f) => [Number(f.id), f.name]))
  const depMap = new Map(depNames.map((d) => [Number(d.id), d.name]))

  return ok({
    profile,
    account,
    submissions,
    reviewer_roles: reviewerAssignments.map((a) => ({
      stage: a.role,
      faculty_id: a.faculty_id,
      department_id: a.department_id,
      faculty_name: a.faculty_id != null ? (facMap.get(a.faculty_id) ?? null) : null,
      department_name:
        a.department_id != null ? (depMap.get(a.department_id) ?? null) : null,
    })),
  })
})
