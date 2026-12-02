# PGSQAF — Project Context

**Postgraduate Studies Quality Appraisal Framework** — The University of Lahore.

A Next.js 15 (App Router) application where admins build versioned appraisal
frameworks (criteria → indicators → rubrics), faculty members complete
self-appraisals as "submissions," and submissions flow through a fixed
multi-stage approval chain: **HOD → DEAN → DEAN_PGSR**.

This file documents the project **as it exists today** — architecture, auth,
data model, workflow rules, and the conventions new code must follow.

Rule for anyone (human or AI) editing this codebase: **follow the conventions
in §5–§9 for all new code.**

---

## 1. Stack

| Layer | Choice |
|-------|--------|
| Framework | Next.js 15 (App Router), React 19, TypeScript strict |
| Database | PostgreSQL via `pg` Pool — raw parameterized SQL, **no ORM** |
| Auth | NextAuth v5 beta — Credentials (admins), Google OAuth (faculty, SAP-verified), dev-only `faculty-test` |
| Validation | Zod (`src/schemas/`) |
| Server state | TanStack Query v5 |
| Styling | Tailwind 3.4 + semantic CSS tokens (`--accent`, `--lvl-*`) |
| UI | `@base-ui/react` primitives, Lucide, Framer Motion (`src/lib/motion.ts`), Recharts, sonner |
| Testing | Vitest (`src/server/scoring/*.test.ts`, `src/server/workflow/*.test.ts`) |
| Deploy | Plesk + PM2 (port 3006); dev on port 3000 |

---

## 2. Roles & authentication

Four roles — `UserRole = "SUPER_ADMIN" | "HOD" | "FACULTY_DEAN" | "FACULTY"` — stored on `users.role` (migration `0010`):

| Role | Login | Notes |
|------|-------|-------|
| `SUPER_ADMIN` | email + password | **The PG office** — administers the system AND reviews at the `DEAN_PGSR` stage |
| `HOD` | email + password | Reviews at stage `HOD`, scoped to `users.department_id` |
| `FACULTY_DEAN` | email + password | Reviews at stage `DEAN`, scoped to `users.faculty_id` |
| `FACULTY` | Google OAuth **or** dev `faculty-test` box | Applicant — reviews nothing |

- **Session:** JWT strategy. `session.user.email` is the applicant identity everywhere.
- **Every signed-in identity has a `users` row:** Google/faculty-test sign-in provisions one with `role='FACULTY'` (`INSERT … ON CONFLICT (email)`, password NULL) so an admin can later promote them to HOD/FACULTY_DEAN with a scope in `/setup`. The session role comes back from the provisioned row — promotions take effect at next sign-in.
- **Reviewer authority IS the role + scope columns.** `reviewers.repo` projects `users` rows into stage assignments (HOD→HOD, FACULTY_DEAN→DEAN, SUPER_ADMIN→DEAN_PGSR); `stages.ts` rules are unchanged. There is no `reviewer_assignments` table.
- **Credentials sign-in:** requires a password — SSO-provisioned FACULTY rows (NULL password) cannot use it.
- **Middleware** (`src/middleware.ts`) fails closed: no token → `/sign-in`; unknown role → `/sign-in`; unmatched path → FACULTY redirects to `/profile`, others pass.

---

## 3. SAP integration (`src/lib/sap.ts`)

- Endpoint: `SAP_BASE_URL` + `SAP_EMP_SERVICE` (`/sap/opu/odata/sap/Z_EMP_INFO_API_SRV`), entity set `empinfoSet('<email>')`, Basic auth.
- **Case-sensitivity:** the SAP key filter is case-sensitive on *both* the entity-set name and the email. `fetchSapEmployee` sweeps:
  - entity-set casings (`empinfoSet`, `EmpinfoSet`, …) — first success cached in `resolvedEntitySet`;
  - email variants — **ALL-CAPS first** (ERP stores emails uppercase), then as-typed, lowercase, Title.Case.
  - Detects `"Resource not found for segment"` in the 404 body to distinguish *wrong set name* from *key miss*.
- **Verified response fields:** `EmployeeId`, `FirstName`, `LastName`, `EmailAddress`, `Department`, `Designation`, `MobileNumber`, `EmploymentStatus`. Mapped once in `toEmployee()` → `SapEmployee`; nothing downstream sees raw OData.
- **Enrichment, not a gate:** sign-in via Google requires an SAP hit, but *submissions* are open to every authenticated user — `start()` uses SAP data when present and falls back to the session identity when not (e.g., DB admins). `submissions.erp_id` is always the lowercased session email.
- In-memory TTL cache (`SAP_CACHE_TTL_SECONDS`, default 600) keyed by lowercase email; logs only hashed emails, never PII.
- `/api/sap-debug?email=…[&set=…]` — SUPER_ADMIN only, disabled in production unless `SAP_DEBUG_ENABLED=true`.

---

## 4. Data model (PostgreSQL, `db/migrations/`)

| Table | Purpose |
|-------|---------|
| `users` | All identities: id, name, email, bcrypt password (NULL for SSO-provisioned faculty), role, `faculty_id`/`department_id` review scope, status |
| `faculties` → `departments` → `programs` | Org hierarchy |
| `frameworks` | Versioned appraisal frameworks (title, version, status DRAFT/PUBLISHED) |
| `criteria` → `indicators` | `criteria.total_weight` = SUM of child `indicators.weight` |
| `rubrics` → `rubric_descriptors` | Seeded levels: Outstanding, Excellent, Good, Average, Poor, Unsatisfactory |
| `framework_assignments` | Scope of a framework: ORGANIZATION / FACULTY / DEPARTMENT / PROGRAM |
| `submissions` | One appraisal. `erp_id` = applicant email (lowercase); snapshot cols `applicant_name/email`, `registration_no` (SAP EmployeeId or email); routing cols `faculty_id`, `department_id`; workflow cols `current_stage`, `review_round`, `submitted_at`, `returned_at`, `approved_at` |
| `submission_answers` | Per-indicator answer: rubric_id, score, response, attachment (data-URL) — FK `ON DELETE RESTRICT` |
| `submission_reviews` | **Append-only** decision history: stage, decision, reviewer snapshot, comment, reason, round |
| `schema_migrations` | Migration ledger — `npm run migrate` is idempotent |

**Submission status enum:** `DRAFT | IN_REVIEW | RETURNED | APPROVED` (legacy `SUBMITTED` value exists but is never written — submit now lands at `IN_REVIEW` + `current_stage`).

---

## 5. Backend architecture — the layering contract

Every API route follows this path; **never skip a layer**:

```
route.ts  →  wrapper  →  zod schema  →  service  →  repo  →  pure fn
(HTTP only)  (auth+ctx)  (validation)  (logic+tx)  (SQL)   (stages/scoring)
```

| File | Exports | Rule |
|------|---------|------|
| `src/server/http/handler.ts` | `withAuth`, `withRoles`, `withAdmin`, `withSuperAdmin`, `withMember`, `withReviewer` | Every route uses a wrapper — uniform auth, try/catch → `fail()`, logging |
| `src/server/http/response.ts` | `ok`, `created`, `fail` | All responses use the envelope `{ data }` / `{ error: {code,message} }` |
| `src/server/http/errors.ts` | `AppError`, `NotFoundError`, `ConflictError`, `BadRequestError`, `ForbiddenError`, `UnauthorizedError` | Services throw these; wrappers map to status codes |
| `src/schemas/*` | zod input schemas | All request bodies parsed here — never `any` |
| `src/server/repos/*` | `frameworks`, `org`, `submissions`, `users`, `reviews`, `reviewers` | Only place SQL lives; parameterized always |
| `src/server/services/*` | same domains + `notify.ts` | Business logic + transactions (`BEGIN`/`COMMIT`, `FOR UPDATE` for reads-then-writes) |
| `src/server/scoring/calculate.ts` | `calculateSubmission` | **Pure** — shared by server submit path and client live-preview |
| `src/server/workflow/stages.ts` | `planStart`, `nextStage`, `canAct`, `assigneesFor`, `isSkipped` | **Pure** — all chain rules in one testable file |

**Ownership:** member APIs always scope queries by `session.user.email` (as `erp_id`) — never trust a client-supplied id. Reviewer APIs authorize per-submission via `canAct` + `FOR UPDATE` freshness checks.

---

## 6. Scoring (`src/server/scoring/calculate.ts`)

Pure function — same code drives the server-side submit computation and the
wizard's live score preview (`components/faculty/scoring.ts` imports it — no
duplicated formula).

- Per-indicator score = selected rubric's `score` (0–100 scale).
- Criterion score = weighted mean of its indicators (`indicators.weight` as %).
- Total = Σ criterion scores × `criteria.total_weight` proportion; `progress` = answered/total.
- `save(action: "submit")` validates completeness (all indicators rated + required attachments), writes `status → IN_REVIEW`, and hands off to the workflow planner.

---

## 7. Approval workflow (`src/server/workflow/`)

Fixed chain: **HOD → DEAN → DEAN_PGSR** (`REVIEW_STAGES`).

**Scope match** — an assignment row governs a submission when:
- `HOD` → `assignment.department_id = submission.department_id`
- `DEAN` → `assignment.faculty_id = submission.faculty_id`
- `DEAN_PGSR` → university-wide (no scope)

**Skip rules:**
- A stage is `SKIPPED` when the *applicant themselves* holds the role for that scope (can't self-review) — `DEAN_PGSR` is never skipped.
- `planStart` refuses submit when a required stage has **no eligible reviewer** → `NO_ELIGIBLE_REVIEWER` conflict, not a stuck submission.
- `canAct` = active scope-matched assignment + actor ≠ applicant. Status/stage freshness is re-checked by the service under `SELECT … FOR UPDATE`.

**Transitions:**
- `APPROVED` at a stage → `nextStage` (auto-skipping inapplicable stages); at the last stage → `status = APPROVED`, `approved_at`.
- `RETURNED` → `status = RETURNED` + mandatory comment (≥10 chars, DB CHECK enforced); applicant edits and resubmits; `review_round` increments.
- Every decision appends a row to `submission_reviews` (including auto-SKIPPED) — the full audit trail.
- `notify.ts` is a post-commit no-op hook — drop SMTP/in-app notifications there without touching services.

---

## 8. API surface

**Admin** (`withAdmin` / `withSuperAdmin`):
- `GET/POST /api/frameworks`, `GET/PUT/DELETE /api/frameworks/[id]` — creation is transactional: header + criteria bundle + `framework_assignments` in one tx.
- `GET/POST /api/frameworks/[id]/criteria`, `GET/PUT /api/frameworks/[id]/criteria/[criteriaId]` — edits refuse (409) when answers reference the criterion (`ON DELETE RESTRICT` → publish a new version instead).
- `GET/POST` + `[id]` for `/api/faculties`, `/api/departments`, `/api/programs`
- `/api/users` + `[id]` (SUPER_ADMIN) — create/edit carries role + scope (department for HOD, faculty for FACULTY_DEAN); scope/role merges are validated server-side
- `GET /api/submissions/[id]/routing` — admin sets `faculty_id`/`department_id` on a submission.

**Member** (`withMember` — any signed-in user; scope = own email):
- `GET /api/profile` → `{ profile: EmpProfile | null, submissions }` (`null` when no SAP record)
- `GET /api/profile/frameworks` → published frameworks for the picker
- `POST /api/submissions` → find/create DRAFT for (email, framework)
- `GET/PATCH/DELETE /api/submissions/[id]` — autosave upserts answers; PATCH `{action:"submit"}` scores + starts the chain; DELETE drafts only.

**Reviewer** (`withReviewer` — any session whose `users.role` maps to a stage):
- `GET /api/reviews` inbox, `/api/reviews/summary`, `/api/reviews/[submissionId]`, `/api/reviews/[submissionId]/attachments/[answerId]`, `POST /api/reviews/[submissionId]/decision`

---

## 9. Frontend map

```
src/app/
  sign-in/            tabs: Faculty (Google) | Admin (email) + dev faculty-test box
  page.tsx            admin dashboard
  frameworks/         list; new; [id] detail; [id]/edit (creator); criteria/{new,[id],[id]/edit}
  profile/            "My Applications" — identity (SAP or session fallback) + submissions + picker
  profile/submissions/[id]  the wizard (autosave, rubric ladder, attachments, progress)
  submissions/        admin pipeline monitor
  reviews/[submissionId]    reviewer view
  setup/              org hierarchy + users + reviewer assignments (SUPER_ADMIN)
  api/                see §8

src/libraries/components/
  faculty/            FacultyDashboard, SubmissionWizard, RubricLadder, ScoreRing,
                      ResultView, AttachmentField, AutosaveStatus, hooks, api, scoring
  frameworks/         FrameworkCreator (3-step: details → criteria → assignment)
  criteria/           CriteriaList, CriteriaDetailView, CriteriaEditView
  reviews/            reviewer inbox + decision UI
  submissions/        pipeline table
  layout/             Sidebar (role-aware nav), MainLayout (mobile nav)
  settings/           OrganizationManagement
```

- Sidebar: role-driven groups — faculty get "My Applications"; admins get dashboard/frameworks/applications; SUPER_ADMIN gets Setup.
- Motion: `MotionConfig reducedMotion="user"` in providers; presets in `src/lib/motion.ts`; never animate large table rows.

---

## 10. Environment

```env
DATABASE_URL=postgresql://user:pass@host:port/db
NEXTAUTH_SECRET=...            # openssl rand -base64 32
NEXTAUTH_URL=http://localhost:3000
GOOGLE_CLIENT_ID=...
GOOGLE_CLIENT_SECRET=...
SAP_BASE_URL=http://uolerp.uol.edu.pk:8000
SAP_EMP_SERVICE=/sap/opu/odata/sap/Z_EMP_INFO_API_SRV
SAP_EMP_BASIC_AUTH_USERNAME=...
SAP_EMP_BASIC_AUTH_PASSWORD=...
SAP_CACHE_TTL_SECONDS=600
SAP_DEBUG_ENABLED=             # "true" only to expose /api/sap-debug in prod
```

Never commit secrets — `.env*` is gitignored; `.env.example` holds placeholders.

## 11. Commands

```bash
npm run dev         # dev server :3000
npm run build       # production build (do NOT run while dev server is up — shared .next)
npm run migrate     # apply db/migrations/*.sql (idempotent, schema_migrations ledger)
npx vitest run      # scoring + workflow stage tests
npx tsx scripts/reset-password.ts <email> <new-password>
```

## 12. Known issues & roadmap

- **Attachments** are data-URL columns (~5 MB cap) — file storage (disk/S3) is a planned phase.
- **Notifications** — `notify.ts` is a no-op hook awaiting SMTP/in-app wiring.
- **`EmploymentStatus`** is extracted from SAP but not yet enforced (could gate ex-employees once UOL confirms the status vocabulary).
- Lint warnings: unused vars in `OrganizationManagement`, `CriteriaList`, `CriteriaDetailView`.
- `.env.example` once contained live-looking credentials — rotate SAP/Google secrets if it was ever deployed publicly.
