"use client"

import * as React from "react"
import {
  Plus,
  Pencil,
  Trash2,
  Building2,
  FolderTree,
  Loader2,
  MoreHorizontal,
  Search,
} from "lucide-react"
import { cn } from "@/lib/utils"
import { Button } from "@/components/ui/button"
import { Input } from "@/components/ui/input"
import { Label } from "@/components/ui/label"
import { Badge } from "@/components/ui/badge"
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
import {
  Select,
  SelectTrigger,
  SelectValue,
  SelectContent,
  SelectItem,
} from "@/components/ui/select"
import type { Faculty, Department } from "@/types"

/* ------------------------------------------------------------------ */
/*  API helpers                                                       */
/* ------------------------------------------------------------------ */

const api = {
  faculties: {
    list: () =>
      fetch("/api/faculties", { cache: "no-store" }).then((r) => r.json()) as Promise<Faculty[]>,
    create: (d: Record<string, unknown>) =>
      fetch("/api/faculties", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).then((r) => r.json()),
    update: (id: number, d: Record<string, unknown>) =>
      fetch(`/api/faculties/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).then((r) => r.json()),
    remove: (id: number) =>
      fetch(`/api/faculties/${id}`, { method: "DELETE" }).then((r) => r.json()),
  },
  departments: {
    list: () =>
      fetch("/api/departments", { cache: "no-store" }).then((r) => r.json()) as Promise<Department[]>,
    create: (d: Record<string, unknown>) =>
      fetch("/api/departments", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).then((r) => r.json()),
    update: (id: number, d: Record<string, unknown>) =>
      fetch(`/api/departments/${id}`, { method: "PATCH", headers: { "Content-Type": "application/json" }, body: JSON.stringify(d) }).then((r) => r.json()),
    remove: (id: number) =>
      fetch(`/api/departments/${id}`, { method: "DELETE" }).then((r) => r.json()),
  },
}

type EntityType = "faculty" | "department"

/* ------------------------------------------------------------------ */
/*  Faculty dialog                                                    */
/* ------------------------------------------------------------------ */

interface FacultyDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entity: Faculty | null
  onSaved: () => void
}

function FacultyDialog({ open, onOpenChange, entity, onSaved }: FacultyDialogProps) {
  const isEdit = !!entity
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [name, setName] = React.useState("")
  const [code, setCode] = React.useState("")
  const [dean, setDean] = React.useState("")
  const [description, setDescription] = React.useState("")

  React.useEffect(() => {
    if (!open) return
    setError(null)
    setName(entity?.name || "")
    setCode(entity?.code || "")
    setDean(entity?.dean || "")
    setDescription(entity?.description || "")
  }, [open, entity])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const payload = { name, code, dean, description }
      if (isEdit) await api.faculties.update(entity.id, payload)
      else await api.faculties.create(payload)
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
          <DialogTitle>{isEdit ? "Edit Faculty" : "Add Faculty"}</DialogTitle>
          <DialogDescription>
            Faculties scope the dean review desk — departments linked to one
            route submissions to its dean.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="fac-name">Name</Label>
            <Input id="fac-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Faculty of Engineering" required autoFocus />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="fac-code">Code</Label>
              <Input id="fac-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. FOE" required className="uppercase" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="fac-dean">Dean (optional)</Label>
              <Input id="fac-dean" value={dean} onChange={(e) => setDean(e.target.value)} placeholder="Dr. John Doe" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="fac-desc">Description (optional)</Label>
            <Input id="fac-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief description" />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">{error}</p>
          )}

          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {isEdit ? "Save Changes" : "Create"}
            </Button>
          </DialogFooter>
        </form>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Department dialog                                                 */
/* ------------------------------------------------------------------ */

interface DepartmentDialogProps {
  open: boolean
  onOpenChange: (open: boolean) => void
  entity: Department | null
  faculties: Faculty[]
  onSaved: () => void
}

function DepartmentDialog({ open, onOpenChange, entity, faculties, onSaved }: DepartmentDialogProps) {
  const isEdit = !!entity
  const [saving, setSaving] = React.useState(false)
  const [error, setError] = React.useState<string | null>(null)

  const [name, setName] = React.useState("")
  const [code, setCode] = React.useState("")
  const [head, setHead] = React.useState("")
  const [description, setDescription] = React.useState("")
  const [facultyId, setFacultyId] = React.useState<number | null>(null)

  React.useEffect(() => {
    if (!open) return
    setError(null)
    setName(entity?.name || "")
    setCode(entity?.code || "")
    setHead(entity?.head || "")
    setDescription(entity?.description || "")
    setFacultyId(entity?.faculty_id ?? null)
  }, [open, entity])

  async function handleSubmit(e: React.FormEvent) {
    e.preventDefault()
    setSaving(true)
    setError(null)
    try {
      const payload = {
        name, code, head, description,
        ...(facultyId != null && { faculty_id: facultyId }),
      }
      if (isEdit) await api.departments.update(entity.id, payload)
      else await api.departments.create(payload)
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
          <DialogTitle>{isEdit ? "Edit Department" : "Add Department"}</DialogTitle>
          <DialogDescription>
            Departments are the unit submissions and HOD reviews attach to.
          </DialogDescription>
        </DialogHeader>

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-1.5">
            <Label htmlFor="dept-name">Name</Label>
            <Input id="dept-name" value={name} onChange={(e) => setName(e.target.value)} placeholder="e.g. Computer Science" required autoFocus />
          </div>

          <div className="grid grid-cols-2 gap-3">
            <div className="space-y-1.5">
              <Label htmlFor="dept-code">Code</Label>
              <Input id="dept-code" value={code} onChange={(e) => setCode(e.target.value)} placeholder="e.g. CS" required className="uppercase" />
            </div>
            <div className="space-y-1.5">
              <Label htmlFor="dept-head">Department Head (optional)</Label>
              <Input id="dept-head" value={head} onChange={(e) => setHead(e.target.value)} placeholder="Dr. Jane Smith" />
            </div>
          </div>

          <div className="space-y-1.5">
            <Label>Faculty (optional)</Label>
            <Select
              value={facultyId != null ? String(facultyId) : "none"}
              onValueChange={(v) => setFacultyId(v === "none" ? null : Number(v))}
            >
              <SelectTrigger className="w-full">
                <SelectValue placeholder="No faculty" />
              </SelectTrigger>
              <SelectContent>
                <SelectItem value="none">No faculty</SelectItem>
                {faculties.map((f) => (
                  <SelectItem key={f.id} value={String(f.id)}>{f.name}</SelectItem>
                ))}
              </SelectContent>
            </Select>
            <p className="text-[0.6875rem] text-muted-foreground">
              Assign a faculty so this department&apos;s submissions reach the dean desk.
            </p>
          </div>

          <div className="space-y-1.5">
            <Label htmlFor="dept-desc">Description (optional)</Label>
            <Input id="dept-desc" value={description} onChange={(e) => setDescription(e.target.value)} placeholder="Brief description" />
          </div>

          {error && (
            <p className="text-sm text-destructive bg-destructive/10 rounded-lg px-3 py-2">{error}</p>
          )}

          <DialogFooter>
            <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
            <Button type="submit" disabled={saving}>
              {saving && <Loader2 size={14} className="animate-spin" />}
              {isEdit ? "Save Changes" : "Create"}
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
  type: EntityType
  entity: Faculty | Department | null
  departments: Department[]
  onDeleted: () => void
}

function DeleteEntityDialog({ open, onOpenChange, type, entity, departments, onDeleted }: DeleteDialogProps) {
  const [deleting, setDeleting] = React.useState(false)

  async function handleDelete() {
    if (!entity) return
    setDeleting(true)
    try {
      if (type === "faculty") await api.faculties.remove((entity as Faculty).id)
      else await api.departments.remove(entity.id)
      onDeleted()
      onOpenChange(false)
    } catch {
      // silent
    } finally {
      setDeleting(false)
    }
  }

  const childCount =
    type === "faculty" && entity
      ? departments.filter((d) => d.faculty_id === (entity as Faculty).id).length
      : 0

  return (
    <Dialog open={open} onOpenChange={onOpenChange}>
      <DialogContent className="sm:max-w-sm">
        <DialogHeader>
          <DialogTitle>Delete {type === "faculty" ? "Faculty" : "Department"}</DialogTitle>
          <DialogDescription>
            Are you sure you want to delete <strong>{entity?.name}</strong>?
            {type === "faculty" && childCount > 0 &&
              ` Its ${childCount} department${childCount !== 1 ? "s" : ""} will also be deleted.`}
            {" "}This action cannot be undone.
          </DialogDescription>
        </DialogHeader>
        <DialogFooter>
          <DialogClose render={<Button variant="outline" type="button" />}>Cancel</DialogClose>
          <Button variant="destructive" onClick={handleDelete} disabled={deleting}>
            {deleting && <Loader2 size={14} className="animate-spin" />}
            Delete
          </Button>
        </DialogFooter>
      </DialogContent>
    </Dialog>
  )
}

/* ------------------------------------------------------------------ */
/*  Main component — faculties + departments registers                */
/* ------------------------------------------------------------------ */

export function OrganizationManagement() {
  const [faculties, setFaculties] = React.useState<Faculty[]>([])
  const [departments, setDepartments] = React.useState<Department[]>([])
  const [loading, setLoading] = React.useState(true)
  const [search, setSearch] = React.useState("")

  const [facDialogOpen, setFacDialogOpen] = React.useState(false)
  const [editingFaculty, setEditingFaculty] = React.useState<Faculty | null>(null)
  const [deptDialogOpen, setDeptDialogOpen] = React.useState(false)
  const [editingDept, setEditingDept] = React.useState<Department | null>(null)

  const [deleteOpen, setDeleteOpen] = React.useState(false)
  const [deleteType, setDeleteType] = React.useState<EntityType>("department")
  const [deletingEntity, setDeletingEntity] = React.useState<Faculty | Department | null>(null)

  const loadAll = React.useCallback(async () => {
    try {
      const [f, d] = await Promise.all([
        api.faculties.list(),
        api.departments.list(),
      ])
      setFaculties(f)
      setDepartments(d)
    } catch {
      // silent
    } finally {
      setLoading(false)
    }
  }, [])

  React.useEffect(() => {
    loadAll()
  }, [loadAll])

  const q = search.trim().toLowerCase()

  const filteredFaculties = React.useMemo(() => {
    if (!q) return faculties
    return faculties.filter(
      (f) =>
        f.name.toLowerCase().includes(q) ||
        f.code.toLowerCase().includes(q) ||
        (f.dean ?? "").toLowerCase().includes(q)
    )
  }, [faculties, q])

  const filteredDepartments = React.useMemo(() => {
    if (!q) return departments
    return departments.filter(
      (d) =>
        d.name.toLowerCase().includes(q) ||
        d.code.toLowerCase().includes(q) ||
        (d.head ?? "").toLowerCase().includes(q) ||
        (d.faculty_name ?? "").toLowerCase().includes(q)
    )
  }, [departments, q])

  function openAdd(type: EntityType) {
    if (type === "faculty") {
      setEditingFaculty(null)
      setFacDialogOpen(true)
    } else {
      setEditingDept(null)
      setDeptDialogOpen(true)
    }
  }

  function openEdit(type: EntityType, entity: Faculty | Department) {
    if (type === "faculty") {
      setEditingFaculty(entity as Faculty)
      setFacDialogOpen(true)
    } else {
      setEditingDept(entity as Department)
      setDeptDialogOpen(true)
    }
  }

  function openDelete(type: EntityType, entity: Faculty | Department) {
    setDeleteType(type)
    setDeletingEntity(entity)
    setDeleteOpen(true)
  }

  const noResults = q && filteredFaculties.length === 0 && filteredDepartments.length === 0

  return (
    <div className="space-y-6">
      {/* Toolbar */}
      <div className="flex items-center justify-between gap-3">
        <div className="relative flex-1 max-w-xs">
          <Search size={14} className="absolute left-2.5 top-1/2 -translate-y-1/2 text-muted-foreground" />
          <Input
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder="Search organization..."
            className="pl-8"
          />
        </div>
        <div className="flex gap-2">
          <Button onClick={() => openAdd("faculty")} size="sm" variant="outline">
            <Plus size={14} />
            Add Faculty
          </Button>
          <Button onClick={() => openAdd("department")} size="sm">
            <Plus size={14} />
            Add Department
          </Button>
        </div>
      </div>

      {noResults && (
        <div className="flex flex-col items-center justify-center py-16 text-center">
          <div className="w-12 h-12 rounded-full bg-muted flex items-center justify-center mb-3">
            <Search size={20} className="text-muted-foreground" />
          </div>
          <p className="text-sm font-medium text-foreground">No results found</p>
          <p className="text-xs text-muted-foreground mt-1">Try a different search</p>
        </div>
      )}

      {/* ------------------------- Faculties ------------------------- */}
      {!noResults && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <Building2 size={14} className="text-blue-500" />
            <h3 className="text-sm font-semibold text-foreground">Faculties</h3>
            <span className="text-xs text-muted-foreground">{filteredFaculties.length}</span>
          </div>

          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ) : filteredFaculties.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ledger/60 px-4 py-6 text-center">
              <p className="text-xs text-muted-foreground">
                {q ? "No faculties match the search" : "No faculties yet — add one so departments can route to a dean"}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-ledger/60 bg-card overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Faculty</TableHead>
                    <TableHead className="w-24">Code</TableHead>
                    <TableHead>Dean</TableHead>
                    <TableHead className="w-28">Departments</TableHead>
                    <TableHead className="w-20">Status</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredFaculties.map((fac) => {
                    const deptCount = departments.filter((d) => d.faculty_id === fac.id).length
                    return (
                      <TableRow key={fac.id} className="group">
                        <TableCell>
                          <div className="flex items-center gap-2.5 min-w-0">
                            <div className="w-7 h-7 rounded-lg bg-blue-500/10 flex items-center justify-center shrink-0">
                              <Building2 size={13} className="text-blue-600 dark:text-blue-400" />
                            </div>
                            <div className="min-w-0">
                              <p className={cn("font-medium text-sm truncate", !fac.status && "text-muted-foreground")}>
                                {fac.name}
                              </p>
                              {fac.description && (
                                <p className="text-xs text-muted-foreground truncate">{fac.description}</p>
                              )}
                            </div>
                          </div>
                        </TableCell>
                        <TableCell>
                          <Badge variant="outline" className="text-[0.625rem] px-1.5 py-0">{fac.code}</Badge>
                        </TableCell>
                        <TableCell className="text-sm text-muted-foreground">
                          {fac.dean || "—"}
                        </TableCell>
                        <TableCell>
                          <span className="text-xs text-muted-foreground">
                            {deptCount} dept{deptCount !== 1 ? "s" : ""}
                          </span>
                        </TableCell>
                        <TableCell>
                          {fac.status ? (
                            <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                              <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                              Active
                            </span>
                          ) : (
                            <Badge variant="destructive" className="text-[0.625rem] px-1.5 py-0">Inactive</Badge>
                          )}
                        </TableCell>
                        <TableCell>
                          <DropdownMenu>
                            <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 transition-opacity" />}>
                              <MoreHorizontal size={14} />
                            </DropdownMenuTrigger>
                            <DropdownMenuContent align="end">
                              <DropdownMenuItem onClick={() => openEdit("faculty", fac)}>
                                <Pencil size={13} />
                                Edit
                              </DropdownMenuItem>
                              <DropdownMenuSeparator />
                              <DropdownMenuItem variant="destructive" onClick={() => openDelete("faculty", fac)}>
                                <Trash2 size={13} />
                                Delete
                              </DropdownMenuItem>
                            </DropdownMenuContent>
                          </DropdownMenu>
                        </TableCell>
                      </TableRow>
                    )
                  })}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}

      {/* ------------------------ Departments ------------------------ */}
      {!noResults && (
        <section className="space-y-2">
          <div className="flex items-center gap-2">
            <FolderTree size={14} className="text-violet-500" />
            <h3 className="text-sm font-semibold text-foreground">Departments</h3>
            <span className="text-xs text-muted-foreground">{filteredDepartments.length}</span>
          </div>

          {loading ? (
            <div className="space-y-2">
              {Array.from({ length: 4 }).map((_, i) => (
                <Skeleton key={i} className="h-10 w-full rounded-lg" />
              ))}
            </div>
          ) : filteredDepartments.length === 0 ? (
            <div className="rounded-xl border border-dashed border-ledger/60 px-4 py-6 text-center">
              <p className="text-xs text-muted-foreground">
                {q ? "No departments match the search" : "No departments yet — add your first one"}
              </p>
            </div>
          ) : (
            <div className="rounded-xl border border-ledger/60 bg-card overflow-hidden">
              <Table>
                <TableHeader>
                  <TableRow>
                    <TableHead>Department</TableHead>
                    <TableHead className="w-24">Code</TableHead>
                    <TableHead>Head</TableHead>
                    <TableHead>Faculty</TableHead>
                    <TableHead className="w-20">Status</TableHead>
                    <TableHead className="w-12" />
                  </TableRow>
                </TableHeader>
                <TableBody>
                  {filteredDepartments.map((dept) => (
                    <TableRow key={dept.id} className="group">
                      <TableCell>
                        <div className="flex items-center gap-2.5 min-w-0">
                          <div className="w-7 h-7 rounded-lg bg-violet-500/10 flex items-center justify-center shrink-0">
                            <FolderTree size={13} className="text-violet-600 dark:text-violet-400" />
                          </div>
                          <div className="min-w-0">
                            <p className={cn("font-medium text-sm truncate", !dept.status && "text-muted-foreground")}>
                              {dept.name}
                            </p>
                            {dept.description && (
                              <p className="text-xs text-muted-foreground truncate">{dept.description}</p>
                            )}
                          </div>
                        </div>
                      </TableCell>
                      <TableCell>
                        <Badge variant="outline" className="text-[0.625rem] px-1.5 py-0">{dept.code}</Badge>
                      </TableCell>
                      <TableCell className="text-sm text-muted-foreground">
                        {dept.head || "—"}
                      </TableCell>
                      <TableCell>
                        <span className="text-xs text-muted-foreground">
                          {dept.faculty_name || "—"}
                        </span>
                      </TableCell>
                      <TableCell>
                        {dept.status ? (
                          <span className="inline-flex items-center gap-1.5 text-xs text-emerald-600 dark:text-emerald-400">
                            <span className="w-1.5 h-1.5 rounded-full bg-emerald-500" />
                            Active
                          </span>
                        ) : (
                          <Badge variant="destructive" className="text-[0.625rem] px-1.5 py-0">Inactive</Badge>
                        )}
                      </TableCell>
                      <TableCell>
                        <DropdownMenu>
                          <DropdownMenuTrigger render={<Button variant="ghost" size="icon-sm" className="opacity-0 group-hover:opacity-100 transition-opacity" />}>
                            <MoreHorizontal size={14} />
                          </DropdownMenuTrigger>
                          <DropdownMenuContent align="end">
                            <DropdownMenuItem onClick={() => openEdit("department", dept)}>
                              <Pencil size={13} />
                              Edit
                            </DropdownMenuItem>
                            <DropdownMenuSeparator />
                            <DropdownMenuItem variant="destructive" onClick={() => openDelete("department", dept)}>
                              <Trash2 size={13} />
                              Delete
                            </DropdownMenuItem>
                          </DropdownMenuContent>
                        </DropdownMenu>
                      </TableCell>
                    </TableRow>
                  ))}
                </TableBody>
              </Table>
            </div>
          )}
        </section>
      )}

      {/* Dialogs */}
      <FacultyDialog
        open={facDialogOpen}
        onOpenChange={setFacDialogOpen}
        entity={editingFaculty}
        onSaved={loadAll}
      />
      <DepartmentDialog
        open={deptDialogOpen}
        onOpenChange={setDeptDialogOpen}
        entity={editingDept}
        faculties={faculties}
        onSaved={loadAll}
      />
      <DeleteEntityDialog
        open={deleteOpen}
        onOpenChange={setDeleteOpen}
        type={deleteType}
        entity={deletingEntity}
        departments={departments}
        onDeleted={loadAll}
      />
    </div>
  )
}
