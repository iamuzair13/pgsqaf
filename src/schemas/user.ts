import { z } from "zod"

const role = z.enum(["SUPER_ADMIN", "HOD", "FACULTY_DEAN", "FACULTY"])

/**
 * Scope rule mirrors the workflow: HOD → department, FACULTY_DEAN →
 * faculty, SUPER_ADMIN/FACULTY → neither. Password is required only for
 * roles that sign in with credentials (non-FACULTY).
 */
function scopeConsistent(input: {
  role?: "SUPER_ADMIN" | "HOD" | "FACULTY_DEAN" | "FACULTY"
  faculty_id?: number | null
  department_id?: number | null
}) {
  if (input.role === "HOD") return !!input.department_id && !input.faculty_id
  if (input.role === "FACULTY_DEAN") return !!input.faculty_id && !input.department_id
  return !input.faculty_id && !input.department_id
}

export const createUserSchema = z
  .object({
    name: z.string().min(1, "Name is required"),
    email: z.string().email("A valid email is required"),
    // FACULTY rows may be passwordless — they sign in via Google/SAP only.
    password: z.string().min(6, "Password must be at least 6 characters").optional(),
    role: role.default("FACULTY"),
    faculty_id: z.number().int().positive().nullish(),
    department_id: z.number().int().positive().nullish(),
  })
  .refine(scopeConsistent, {
    message:
      "Scope does not match the role: HOD needs a department, Faculty Dean a faculty, others neither",
  })
  .refine((i) => i.role === "FACULTY" || !!i.password, {
    message: "Password is required for roles that sign in with credentials",
    path: ["password"],
  })

export const updateUserSchema = z.object({
  name: z.string().min(1).optional(),
  email: z.string().email().optional(),
  role: role.optional(),
  status: z.boolean().optional(),
  faculty_id: z.number().int().positive().nullish(),
  department_id: z.number().int().positive().nullish(),
  // Optional password reset; empty string means "leave unchanged"
  password: z.string().optional(),
})

export type CreateUserInput = z.infer<typeof createUserSchema>
export type UpdateUserInput = z.infer<typeof updateUserSchema>
