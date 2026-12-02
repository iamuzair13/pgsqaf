"use client"

import * as React from "react"
import { motion, AnimatePresence } from "framer-motion"
import {
  UserPlus,
  MoreHorizontal,
  Pencil,
  Trash2,
  Shield,
  ShieldCheck,
  Loader2,
  Search,
  Mail,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
import { Switch } from "@/components/ui/switch"
import { Skeleton } from "@/components/ui/skeleton"
import {
  Table,
  TableHeader,
  TableBody,
  TableRow,
  TableHead,
  TableCell,
} from "@/components/ui/table"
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
  DropdownMenu,
  DropdownMenuTrigger,
  DropdownMenuContent,
  DropdownMenuItem,
  DropdownMenuSeparator,
} from "@/components/ui/dropdown-menu"
import type { User, UserRole } from "@/types"

/* ------------------------------------------------------------------ */
/*  Types                                                             */
/* ------------------------------------------------------------------ */

interface UserFormData {
  name: string
  email: string
  password: string
  role: UserRole
  faculty_id: number | null
  department_id: number | null
}

interface NamedScope {
  id: number
  name: string
}

const ROLE_LABELS: Record<UserRole, { label: string; hint: string }> = {
  SUPER_ADMIN: { label: "Head PGSR", hint: "Administers the system and reviews last" },
  HOD: { label: "HOD", hint: "Reviews appraisals for one department" },
  FACULTY_DEAN: { label: "Faculty Dean", hint: "Reviews appraisals for one faculty" },
  FACULTY: { label: "Faculty", hint: "Submits appraisals — Google/SAP sign-in" },
}

/* ------------------------------------------------------------------ */
/*  API helpers                                                       */
/* ------------------------------------------------------------------ */

async function fetchUsers(): Promise<User[]> {
  const res = await fetch("/api/users", { cache: "no-store" })
  if (!res.ok) throw new Error("Failed to fetch users")
  return res.json()
}

async function fetchScopes(role: UserRole): Promise<NamedScope[]> {
  if (role === "HOD") {
    const res = await fetch("/api/departments", { cache: "no-store" })
    if (!res.ok) throw new Error("Failed to fetch departments")
    return res.json()
  }
  if (role === "FACULTY_DEAN") {
    const res = await fetch("/api/faculties", { cache: "no-store" })
    if (!res.ok) throw new Error("Failed to fetch faculties")
    return res.json()
  }
  return []
}

async function createUser(data: UserFormData) {
  const res = await fetch("/api/users", {
    method: "POST",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || "Failed to create user")
  }
  return res.json()
}

async function updateUser(id: number, data: Partial<UserFormData> & { status?: boolean }) {
  const res = await fetch(`/api/users/${id}`, {
    method: "PATCH",
    headers: { "Content-Type": "application/json" },
    body: JSON.stringify(data),
  })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || "Failed to update user")
  }
  return res.json()
}

async function deleteUser(id: number) {
  const res = await fetch(`/api/users/${id}`, { method: "DELETE" })
  if (!res.ok) {
    const err = await res.json()
    throw new Error(err.error || "Failed to delete user")
  }
}

/* ------------------------------------------------------------------ */
/*  Role badge                                                        */
/* ------------------------------------------------------------------ */

function RoleBadge({ role }: { role: UserRole }) {
  const Icon = role === "SUPER_ADMIN" ? ShieldCheck : Shield
  const variant =
    role === "SUPER_ADMIN" ? "default" : role === "FACULTY" ? "outline" : "secondary"
  return (
    <Badge variant={variant} className="gap-1">
      <Icon size={11} />
      {ROLE_LABELS[role]?.label ?? role}
    </Badge>
  )
}

/* ------------------------------------------------------------------ */
/*  User form dialog (create / edit)                                  */
/* ------------------------------------------------------------------ */

interface UserFormDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: User | null
  onSaved: () => void
}

function UserFormDialog({ open, onOpenChange, user, onSaved }: UserFormDialogProps) {
  const isEdit = !!user
  const [name, setName] = React.useState("")
  const [email, setEmail] = React.useState("")
  const [password, setPassword] = React.useState("")
  const [role, setRole] = React.useState<UserRole>("FACULTY")
  const [facultyId, setFacultyId] = React.useState<number | null>(null)
  const [departmentId, setDepartmentId] = React.useState<number | null>(null)
  const [scopes, setScopes] = React.useState<NamedScope[]>([])
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const needsPassword = role !== "FACULTY"

  React.useEffect(() => {
    if (open) {
      setName(user?.name ?? "")
      setEmail(user?.email ?? "")
      setPassword("")
      setRole(user?.role ?? "FACULTY")
      setFacultyId(user?.faculty_id ?? null)
      setDepartmentId(user?.department_id ?? null)
      setError(null)
    }
  }, [open, user])

  // Load the scope options for the selected role — HOD picks a
  // department, Faculty Dean a faculty, other roles pick nothing.
  React.useEffect(() => {
    let live = true
    fetchScopes(role)
      .then((rows) => live && setScopes(rows))
      .catch(() => live && setScopes([]))
    return () => {
      live = false
    }
  }, [role])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)

    const scoped = {
      faculty_id: role === "FACULTY_DEAN" ? facultyId : null,
      department_id: role === "HOD" ? departmentId : null,
    }
    try {
      if (isEdit) {
        const payload: Record<string, unknown> = { name, email, role, ...scoped }
        if (password) payload.password = password
        await updateUser(user!.id, payload)
      } else {
        await createUser({ name, email, password, role, ...scoped })
      }
      onSaved()
      onOpenChange(false)
    } catch (err) {
      setError(err instanceof Error ? err.message : "Something went wrong")
    } finally {
      setSaving(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-md">
        <DialogHeader>
          <DialogTitle>{isEdit ? "Edit User" : "Add New User"}</DialogTitle>
          <DialogDescription>
            {isEdit
              ? "Update user details. Leave password blank to keep current."
              : "Create a user — reviewers need a password, faculty sign in with Google/SAP."}
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          {/* Name */}
          <div className="space-y-1.5">
            <Label htmlFor="user-name">Full Name</Label>
            <Input
              id="user-name"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="John Doe"
              required
              autoFocus
            />
          </div>

          {/* Email */}
          <div className="space-y-1.5">
            <Label htmlFor="user-email">Email</Label>
            <Input
              id="user-email"
              type="email"
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              placeholder="john@uol.edu.pk"
              required
            />
          </div>

          {/* Role — the desk this person occupies */}
          <div className="space-y-1.5">
            <Label>Role</Label>
            <div className="grid grid-cols-2 gap-2">
              {(Object.keys(ROLE_LABELS) as UserRole[]).map((r) => {
                const meta = ROLE_LABELS[r]
                const Icon = r === "SUPER_ADMIN" ? ShieldCheck : Shield
                return (
                  <button
                    key={r}
                    type="button"
                    onClick={() => {
                      setRole(r)
                      setFacultyId(null)
                      setDepartmentId(null)
                    }}
                    className={cn(
                      "rounded-lg border px-3 py-2 text-sm font-medium transition-colors text-left",
                      role === r
                        ? "border-primary bg-primary/5 text-foreground"
                        : "border-ledger text-muted-foreground hover:bg-muted"
                    )}
                  >
                    <Icon size={14} className="inline mr-1.5" />
                    {meta.label}
                    <p className="text-xs text-muted-foreground mt-0.5 font-normal">
                      {meta.hint}
                    </p>
                  </button>
                )
              })}
            </div>
          </div>

          {/* Review scope — department for HOD, faculty for Faculty Dean */}
          {(role === "HOD" || role === "FACULTY_DEAN") && (
            <div className="space-y-1.5">
              <Label htmlFor="user-scope">
                {role === "HOD" ? "Department" : "Faculty"}
              </Label>
              <select
                id="user-scope"
                value={(role === "HOD" ? departmentId : facultyId) ?? ""}
                onChange={(e) => {
                  const v = e.target.value ? Number(e.target.value) : null
                  if (role === "HOD") setDepartmentId(v)
                  else setFacultyId(v)
                }}
                required
                className="w-full rounded-lg border border-ledger bg-background px-3 py-2 text-sm"
              >
                <option value="" disabled>
                  Select a {role === "HOD" ? "department" : "faculty"}…
                </option>
                {scopes.map((s) => (
                  <option key={s.id} value={s.id}>
                    {s.name}
                  </option>
                ))}
              </select>
            </div>
          )}

          {/* Password — required for credential sign-in (non-FACULTY) */}
          <div className="space-y-1.5">
            <Label htmlFor="user-password">
              {isEdit
                ? "New Password (optional)"
                : needsPassword
                  ? "Password"
                  : "Password (optional — Google/SAP sign-in)"}
            </Label>
            <Input
              id="user-password"
              type="password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              placeholder={
                isEdit
                  ? "Leave blank to keep current"
                  : needsPassword
                    ? "Min 6 characters"
                    : "Leave blank for SSO-only"
              }
              required={!isEdit && needsPassword}
            />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">
              {error}
            </p>
          )}

          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>
              Cancel
            </DialogClose>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {isEdit ? "Save Changes" : "Create User"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Delete confirm dialog                                             */
/* ------------------------------------------------------------------ */

interface DeleteDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  user: User | null
  onDeleted: () => void
}

function DeleteDialog({ open, onOpenChange, user, onDeleted }: DeleteDialogProps) {
  const [deleting, setDeleting] = React.useState(false)

  async function handleDelete() {
    if (!user) return
    setDeleting(true)
    try {
      await deleteUser(user.id)
      onDeleted()
      onOpenChange(false)
    } catch {
      // error handling — toast could be added
    } finally {
      setDeleting(false)
    }
  }

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete User</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete <strong>{user?.name}</strong> ({user?.email})?
            This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" type="button" />}>
            Cancel
          </DialogClose>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting && <Loader2 size={14} className="animate-spin" />}
            Delete User
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Main component                                                    */
/* ------------------------------------------------------------------ */

export function UserManagement() {
  const [users, setUsers] = React.useState<User[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState("")
  const [formOpen, setFormOpen] = React.useState(false)
  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [editingUser, setEditingUser] = React.useState<User | null>(null)
  const [deletingUser, setDeletingUser] = React.useState<User | null>(null)
  const [togglingId, setTogglingId] = React.useState<number | null>(null)

  const loadUsers = React.useCallback(async () => {
    try {
      const data = await fetchUsers()
      setUsers(data)
    } catch {
      // silent
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    loadUsers()
  }, [loadUsers])

  const filtered = React.useMemo(() => {
    if (!search.trim()) return users
    const q = search.toLowerCase()
    return users.filter(
      (u) => u.name.toLowerCase().includes(q) || u.email.toLowerCase().includes(q)
    )
  }, [users, search])

  function handleAdd() {
    setEditingUser(null)
    setFormOpen(true)
  }

  function handleEdit(user: User) {
    setEditingUser(user)
    setFormOpen(true)
  }

  function handleDeleteClick(user: User) {
    setDeletingUser(user)
    setDeleteOpen(true)
  }

  async function handleToggleStatus(user: User) {
    setTogglingId(user.id)
    try {
      await updateUser(user.id, { status: !user.status })
      setUsers((prev) =>
        prev.map((u) => (u.id === user.id ? { ...u, status: !u.status } : u))
      )
    } catch {
      // silent
    } finally {
      setTogglingId(null)
    }
  }

  return (
    <div className="space-y-4">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search users..."
            className="pl-8"
          />
        </div>
        <Button onClick={handleAdd} size="sm">
          <UserPlus size={14} />
          Add User
        </Button>
      </div>

      {/* Table */}
      {loading ? (
        <div className="space-y-2">
          {Array.from({ length: 4 }).map((_, i) => (
            <Skeleton key={i} className="h-12 w-full rounded-lg" />
          ))}
        </div>
      ) : filtered.length === 0 ? (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
            <Mail size={20} className="text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">No users found</p>
          <p className="text-xs text-muted-foreground mt-1">
            {search ? "Try a different search term" : "Add your first admin user to get started"}
          </p>
        </div>
      ) : (
        <Table>
          <TableHeader>
            <TableRow>
              <TableHead className="w-[50px]">#</TableHead>
              <TableHead>Name</TableHead>
              <TableHead>Email</TableHead>
              <TableHead>Role</TableHead>
              <TableHead className="w-[80px]">Status</TableHead>
              <TableHead className="w-[50px]"></TableHead>
            </TableRow>
          </TableHeader>
          <TableBody>
            <AnimatePresence mode="popLayout">
              {filtered.map((user, i) => (
                <motion.tr
                  key={user.id}
                  layout
                  initial={{ opacity: 0 }}
                  animate={{ opacity: 1 }}
                  exit={{ opacity: 0 }}
                  transition={{ duration: 0.15 }}
                  className="border-b transition-colors hover:bg-muted/50"
                >
                  <TableCell className="text-muted-foreground text-xs tabular-nums">
                    {i + 1}
                  </TableCell>
                  <TableCell>
                    <div className="flex items-center gap-2.5">
                      <div className="w-7 h-7 rounded-full bg-primary/10 flex items-center justify-center text-[10px] font-bold text-primary shrink-0">
                        {user.name.split(" ").map((n) => n[0]).join("").slice(0, 2).toUpperCase()}
                      </div>
                      <span className="font-medium text-sm">{user.name}</span>
                    </div>
                  </TableCell>
                  <TableCell className="text-muted-foreground text-sm">
                    {user.email}
                  </TableCell>
                  <TableCell>
                    <RoleBadge role={user.role} />
                  </TableCell>
                  <TableCell>
                    <Switch
                      checked={user.status}
                      onCheckedChange={() => handleToggleStatus(user)}
                      disabled={togglingId === user.id}
                      aria-label={`Toggle ${user.name} status`}
                    />
                  </TableCell>
                  <TableCell>
                    <DropdownMenu>
                      <DropdownMenuTrigger
                        render={
                          <Button variant="ghost" size="icon-sm" aria-label="User actions" />
                        }
                      >
                        <MoreHorizontal size={14} />
                      </DropdownMenuTrigger>
                      <DropdownMenuContent align="end">
                        <DropdownMenuItem onClick={() => handleEdit(user)}>
                          <Pencil size={13} />
                          Edit
                        </DropdownMenuItem>
                        <DropdownMenuSeparator />
                        <DropdownMenuItem
                          variant="destructive"
                          onClick={() => handleDeleteClick(user)}
                        >
                          <Trash2 size={13} />
                          Delete
                        </DropdownMenuItem>
                      </DropdownMenuContent>
                    </DropdownMenu>
                  </TableCell>
                </motion.tr>
              ))}
            </AnimatePresence>
          </TableBody>
        </Table>
      )}

      {/* Dialogs */}
      <UserFormDialog
        open={formOpen}
        onOpenChange={setFormOpen}
        user={editingUser}
        onSaved={loadUsers}
      />
      <DeleteDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        user={deletingUser}
        onDeleted={loadUsers}
      />
    </div>
  )
}
