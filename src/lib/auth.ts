import NextAuth from "next-auth";
import Credentials from "next-auth/providers/credentials";
import Google from "next-auth/providers/google";
import bcrypt from "bcryptjs";
import { query } from "@/lib/db";
import { fetchSapEmployee } from "@/lib/sap";
import type { UserRole } from "@/types";

/**
 * Employee/faculty sign-in resolution, shared by the Google provider and
 * the dev-test provider.
 *
 * The internal `users` table is authoritative for access and role (RBAC):
 * an existing row decides whether sign-in is allowed (`status`) and which
 * role the session gets — a promoted reviewer keeps HOD/FACULTY_DEAN/
 * SUPER_ADMIN across sign-ins.
 *
 * SAP is enrichment, not a gate: when the email exists in empinfoSet it
 * supplies the display name (and emp id), but a miss no longer rejects
 * the sign-in. Unknown emails are provisioned as FACULTY — the base
 * applicant role. Whenever SAP resolves we persist a snapshot of the
 * register fields on the users row so /profile can still show the
 * university record if a later lookup misses or SAP is down.
 */
async function resolveEmployeeUser(email: string, fallbackName: string | null) {
  const employee = await fetchSapEmployee(email);
  const name = employee?.name ?? fallbackName ?? email;

  const existing = await query<{
    id: number;
    name: string;
    role: UserRole;
    status: boolean;
  }>("SELECT id, name, role, status FROM users WHERE email = $1 LIMIT 1", [
    email,
  ]);

  const row = existing[0];
  if (row) {
    if (!row.status) return null; // deactivated — RBAC denies access
    if (employee) {
      await query(
        `UPDATE users SET
           sap_emp_no = $1, sap_designation = $2, sap_department = $3,
           sap_faculty = $4, sap_campus = $5, sap_mobile = $6,
           sap_employment_status = $7, sap_synced_at = NOW()
         WHERE id = $8`,
        [
          employee.empId, employee.designation, employee.department,
          employee.faculty, employee.campus, employee.mobile,
          employee.employmentStatus,
          row.id,
        ]
      );
    }
    return { dbId: row.id, role: row.role, name, employee };
  }

  // Not in the internal DB — provision as a normal user (FACULTY).
  // ON CONFLICT covers a concurrent first sign-in of the same email.
  await query(
    `INSERT INTO users (
       name, email, role, status,
       sap_emp_no, sap_designation, sap_department,
       sap_faculty, sap_campus, sap_mobile, sap_employment_status,
       sap_synced_at
     )
     VALUES ($1, $2, 'FACULTY', TRUE, $3, $4, $5, $6, $7, $8, $9, $10)
     ON CONFLICT (email) DO NOTHING`,
    [
      name, email,
      employee?.empId ?? null,
      employee?.designation ?? null, employee?.department ?? null,
      employee?.faculty ?? null, employee?.campus ?? null,
      employee?.mobile ?? null, employee?.employmentStatus ?? null,
      employee ? new Date() : null,
    ]
  );
  return { dbId: null, role: "FACULTY" as UserRole, name, employee };
}

export const { handlers, signIn, signOut, auth } = NextAuth({
  providers: [
    Credentials({
      id: "credentials",
      name: "credentials",
      credentials: {
        email: { label: "Email", type: "email" },
        password: { label: "Password", type: "password" },
      },
      async authorize(credentials) {
        const email = credentials?.email as string | undefined;
        const password = credentials?.password as string | undefined;

        if (!email || !password) return null;

        const rows = await query<{
          id: number;
          name: string;
          email: string;
          password: string;
          role: UserRole;
          status: boolean;
        }>(
          "SELECT id, name, email, password, role, status FROM users WHERE email = $1 LIMIT 1",
          [email.toLowerCase().trim()]
        );

        const user = rows[0];
        if (!user || !user.status) return null;
        // SSO-provisioned rows (FACULTY) have no password — credentials fail.
        if (!user.password) return null;

        const valid = await bcrypt.compare(password, user.password);
        if (!valid) return null;

        return {
          id: String(user.id),
          name: user.name,
          email: user.email,
          role: user.role,
        };
      },
    }),

    Credentials({
      id: "faculty-test",
      name: "faculty-test",
      credentials: {
        email: { label: "Faculty email", type: "email" },
      },
      async authorize(credentials) {
        const email = String(credentials?.email ?? "").trim().toLowerCase();
        if (!email || !email.includes("@")) return null;

        const resolved = await resolveEmployeeUser(email, null);
        if (!resolved) return null;

        return {
          id:
            resolved.employee?.empId ??
            (resolved.dbId ? String(resolved.dbId) : email),
          name: resolved.name,
          email,
          role: resolved.role,
        };
      },
    }),

    Google({
      clientId: process.env.GOOGLE_CLIENT_ID,
      clientSecret: process.env.GOOGLE_CLIENT_SECRET,
    }),
  ],

  callbacks: {
    async signIn({ user, account }) {
      if (account?.provider === "google") {
        const email = user.email?.toLowerCase();
        if (!email) return false;

        // Normalize to lowercase so submissions key on a canonical erp_id
        // regardless of Google account display casing.
        const resolved = await resolveEmployeeUser(email, user.name ?? null);
        if (!resolved) return false;

        user.name = resolved.name;
        user.email = email;
        (user as { role?: string }).role = resolved.role;

        return true;
      }

      return true;
    },

    async jwt({ token, user }) {
      if (user) {
        token.id = user.id ?? "";
        token.role = (user as { role?: string }).role ?? "";
      }
      return token;
    },

    async session({ session, token }) {
      if (session.user) {
        session.user = {
          ...session.user,
          id: token.id as string,
          role: token.role as string,
        } as typeof session.user;
      }
      return session;
    },
  },

  pages: {
    signIn: "/sign-in",
  },

  session: { strategy: "jwt" },

  secret: process.env.NEXTAUTH_SECRET,
});
