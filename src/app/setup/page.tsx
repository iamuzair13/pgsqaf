"use client"

import { Users, Building2 } from "lucide-react"
import { MainLayout } from "@/libraries/components/layout/MainLayout"
import { UserManagement } from "@/libraries/components/settings/UserManagement"
import { OrganizationManagement } from "@/libraries/components/settings/OrganizationManagement"
import { Tabs, TabsList, TabsTrigger, TabsContent } from "@/components/ui/tabs"

export default function SetupPage() {
  return (
    <MainLayout>
      <div className="space-y-6">
        {/* Page header */}
        <div className="border-b border-ledger pb-5">
          <p className="text-xs text-muted-foreground">The office directory</p>
          <h1 className="register-title mt-1 text-3xl leading-tight">System setup</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Manage users, review roles, and organization structure
          </p>
        </div>

        {/* Tabs */}
        <Tabs defaultValue="users" className="flex flex-col">
          <TabsList variant="line">
            <TabsTrigger value="users">
              <Users size={14} />
              Users
            </TabsTrigger>
            <TabsTrigger value="organization">
              <Building2 size={14} />
              Organization
            </TabsTrigger>
          </TabsList>

          {/* Users tab */}
          <TabsContent value="users" className="mt-4">
            <div className="rounded-xl border border-ledger/60 bg-card p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">Users &amp; Review Roles</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Head PGSR, HODs, faculty deans, and faculty — role determines review desk
                </p>
              </div>
              <UserManagement />
            </div>
          </TabsContent>

          {/* Organization tab */}
          <TabsContent value="organization" className="mt-4">
            <div className="rounded-xl border border-ledger/60 bg-card p-5 space-y-4">
              <div>
                <h2 className="text-base font-semibold text-foreground">Organization</h2>
                <p className="text-xs text-muted-foreground mt-0.5">
                  Faculties scope the dean desk; departments take submissions and HOD reviews
                </p>
              </div>
              <OrganizationManagement />
            </div>
          </TabsContent>

        </Tabs>
      </div>
    </MainLayout>
  )
}
