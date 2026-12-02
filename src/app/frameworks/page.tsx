import { MainLayout } from "@/libraries/components/layout/MainLayout";
import { FrameworksTable } from "@/libraries/components/frameworks/FrameworksTable";

export default function FrameworksPage() {
  return (
    <MainLayout>
      <div className="space-y-6 animate-fade-in">
        <header className="border-b border-ledger pb-5">
          <p className="text-xs text-muted-foreground">The rulebook</p>
          <h1 className="register-title mt-1 text-3xl leading-tight">Frameworks</h1>
          <p className="text-sm text-muted-foreground mt-1">
            Versioned appraisal frameworks — criteria, indicators, rubric ladders.
          </p>
        </header>
        <section aria-label="Frameworks list">
          <FrameworksTable />
        </section>
      </div>
    </MainLayout>
  );
}
