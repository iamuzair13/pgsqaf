export type FrameworkStatus = "DRAFT" | "PUBLISHED" | "ARCHIVED";
/** SUPER_ADMIN is the Head PGSR desk; HOD/FACULTY_DEAN review; FACULTY submits. */
export type UserRole = "SUPER_ADMIN" | "HOD" | "FACULTY_DEAN" | "FACULTY";

export interface User {
  id: number;
  name: string;
  email: string;
  role: UserRole;
  status: boolean;
  /** Review scope — department for HOD, faculty for FACULTY_DEAN, else null. */
  faculty_id?: number | null;
  department_id?: number | null;
}

export interface Framework {
  id: number;
  title: string;
  description: string;
  status: FrameworkStatus;
  version: string;
  created_by: number;
  created_by_name?: string;
  criteria_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Criteria {
  id: number;
  framework_id: number;
  title: string;
  domain: string;
  measure: string;
  total_weight: number;
  display_order: number;
  indicators_count?: number;
}

export type IndicatorResponseType = "YES_NO" | "NUMERIC" | "TEXT";

export interface Indicator {
  id: number;
  criteria_id: number;
  question: string;
  weight: number;
  require_attachment: boolean;
  response_type: IndicatorResponseType;
  display_order: number;
}

export interface RubricDescriptor {
  id: number;
  name: string;
}

export interface Rubric {
  id: number;
  criteria_id: number;
  score: number;
  descriptor_id: number;
  descriptor_name?: string;
  performance_standard: string;
  display_order: number;
}

export interface CriteriaQuantification {
  id: number;
  criteria_id: number;
  assigned_score: number;
  weight_factor: number;
  weighted_score: number;
}

export interface Evidence {
  id: number;
  criteria_id: number;
  title: string;
  description: string;
  require_attachment: boolean;
  file_path: string;
}

/* ------------------------------------------------------------------ */
/*  Organization Hierarchy                                            */
/* ------------------------------------------------------------------ */

export interface Faculty {
  id: number;
  name: string;
  code: string;
  dean: string | null;
  description: string | null;
  status: boolean;
  department_count?: number;
  program_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Department {
  id: number;
  faculty_id: number | null;
  faculty_name?: string;
  name: string;
  code: string;
  head: string | null;
  description: string | null;
  status: boolean;
  program_count?: number;
  created_at?: string;
  updated_at?: string;
}

export interface Program {
  id: number;
  department_id: number;
  department_name?: string;
  faculty_name?: string;
  name: string;
  code: string;
  level: string;
  duration_years: number;
  description: string | null;
  status: boolean;
  created_at?: string;
  updated_at?: string;
}

export interface OrganizationTree {
  faculty: Faculty;
  departments: Array<{
    department: Department;
    programs: Program[];
  }>;
}

/* ------------------------------------------------------------------ */
/*  Framework Assignments                                             */
/* ------------------------------------------------------------------ */

export type AssignmentScope = "ORGANIZATION" | "FACULTY" | "DEPARTMENT" | "PROGRAM";

export interface FrameworkAssignment {
  id: number;
  framework_id: number;
  scope_type: AssignmentScope;
  faculty_id: number | null;
  department_id: number | null;
  program_id: number | null;
  faculty_name?: string;
  department_name?: string;
  program_name?: string;
  created_at?: string;
}

import type { ReviewStage, SubmissionReview, SubmissionStatus } from "./workflow";
export type { SubmissionStatus };

export interface EmpProfile {
  erp_id: string; // faculty member's university email (the SAP identifier)
  name: string;
  email: string;
  emp_no: string;
  designation: string;
  department: string;
  faculty: string;
  campus: string;
  mobile: string;
  employment_status: string;
}

export interface SubmissionSummary {
  id: number;
  framework_id: number;
  framework_title: string;
  framework_version: string;
  status: SubmissionStatus;
  current_stage?: ReviewStage | null;
  review_round?: number;
  progress: number;
  total_score: number | null;
  answered_count: number;
  indicator_count: number;
  submitted_at: string | null;
  created_at: string;
  updated_at: string;
}

export interface SubmissionAnswer {
  /** submission_answers.id — used for reviewer attachment downloads. */
  answer_id?: number | null;
  indicator_id: number;
  /** rubric_id/score are LEGACY-model fields; TYPED answers use the
   *  response_type-matched column below instead. */
  rubric_id: number | null;
  score: number | null;
  response: string;
  answer_bool?: boolean | null;
  answer_number?: number | null;
  attachment_name: string | null;
  attachment_type: string | null;
  attachment_data?: string | null;
}

export interface SubmissionIndicator extends Indicator {
  answer: SubmissionAnswer | null;
}

/**
 * Criterion-level evaluation (TYPED model): one manually selected rubric
 * grade plus the Yes/No evidence toggle and optional upload.
 * evidence_flag === false keeps the file columns retained but inactive —
 * a flip back to true restores them.
 */
export interface SubmissionCriteriaEval {
  criteria_id: number;
  rubric_id: number | null;
  score: number | null;
  evidence_flag: boolean | null;
  evidence_name: string | null;
  evidence_type: string | null;
  evidence_data?: string | null;
}

export type SubmissionEvalModel = "LEGACY" | "TYPED";

export interface SubmissionCriteria extends Criteria {
  indicators: SubmissionIndicator[];
  rubrics: Rubric[];
  /** Present on TYPED submissions; null on LEGACY. */
  eval?: SubmissionCriteriaEval | null;
}

export interface SubmissionDetail extends SubmissionSummary {
  erp_id: string;
  applicant_name: string;
  applicant_email: string;
  eval_model: SubmissionEvalModel;
  registration_no: string;
  faculty: string;
  department: string;
  program: string;
  framework_description: string;
  criteria: SubmissionCriteria[];
  returned_at?: string | null;
  approved_at?: string | null;
  reviews?: SubmissionReview[];
  latest_return_comment?: string | null;
  latest_return_stage?: ReviewStage | null;
}

/* ------------------------------------------------------------------ */
/*  SAP Employee (empinfoSet OData response)                          */
/* ------------------------------------------------------------------ */

export interface SapEmployee {
  /** Canonical identifier: the university email used for the SAP lookup. */
  email: string;
  /** SAP personnel number (EmployeeId / Pernr), when the service returns one. */
  empId: string | null;
  name: string;
  designation: string | null;
  department: string | null;
  faculty: string | null;
  campus: string | null;
  mobile: string | null;
  /** Raw SAP status code (e.g. "1" = active) — kept for future gating. */
  employmentStatus: string | null;
}

/* ------------------------------------------------------------------ */
/*  NextAuth session augmentation                                     */
/* ------------------------------------------------------------------ */

declare module "next-auth" {
  interface Session {
    user: {
      id: string;
      name: string;
      email: string;
      role: UserRole;
    }
  }
}

declare module "next-auth/jwt" {
  interface JWT {
    id: string;
    role: string;
  }
}
