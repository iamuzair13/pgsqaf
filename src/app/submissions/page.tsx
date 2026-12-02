import { MainLayout } from "@/libraries/components/layout/MainLayout"
import { PipelineTable } from "@/libraries/components/submissions/PipelineTable"

export default function SubmissionsPage() {
  return (
    <MainLayout>
      <div className="space-y-6">
        <div className="border-b border-ledger pb-5">
          <h1 className="register-title text-3xl leading-tight">Submissions</h1>
          <p className="mt-1 text-sm text-muted-foreground">
            Every appraisal in the system — where it sits in the approval chain,
            and whether a reviewer is assigned for the next step.
          </p>
        </div>
        <PipelineTable />
      </div>
    </MainLayout>
  )
}
