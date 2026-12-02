import { DocketDashboard } from "@/libraries/components/dashboard/DocketDashboard";
import { MainLayout } from "@/libraries/components/layout/MainLayout";
import { query } from "@/lib/db";
import { getDocket } from "@/server/analytics/docket";

export const dynamic = "force-dynamic";

async function getOrgCounts() {
  try {
    const [users, faculties, departments, programs] = await Promise.all([
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM users"),
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM faculties"),
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM departments"),
      query<{ count: string }>("SELECT COUNT(*)::text AS count FROM programs"),
    ]);
    return {
      admins: parseInt(users[0]?.count ?? "0", 10),
      faculties: parseInt(faculties[0]?.count ?? "0", 10),
      departments: parseInt(departments[0]?.count ?? "0", 10),
      programs: parseInt(programs[0]?.count ?? "0", 10),
    };
  } catch {
    return { admins: 0, faculties: 0, departments: 0, programs: 0 };
  }
}

export default async function HomePage() {
  const [counts, docket] = await Promise.all([getOrgCounts(), getDocket()]);
  const today = new Date().toLocaleDateString("en-GB", {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  });

  const org: [string, number][] = [
    ["Users", counts.admins],
    ["Faculties", counts.faculties],
    ["Departments", counts.departments],
    ["Programs", counts.programs],
  ];

  return (
    <MainLayout>
      <div className="mx-auto max-w-[1200px] space-y-5">
        <header className="flex flex-wrap items-end justify-between gap-4">
          <div>
            <h1 className="text-2xl font-semibold tracking-tight text-foreground">
              Dashboard
            </h1>
            <p className="mt-1 text-sm text-muted-foreground">
              Postgraduate appraisal pipeline — {today}
            </p>
          </div>
          <dl className="flex items-center gap-5 text-right">
            {org.map(([label, value]) => (
              <div key={label} className="text-right">
                <dd className="text-base font-semibold leading-none tabular-nums text-foreground">
                  {value}
                </dd>
                <dt className="mt-0.5 text-[0.6875rem] text-muted-foreground">{label}</dt>
              </div>
            ))}
          </dl>
        </header>

        <DocketDashboard data={docket} />
      </div>
    </MainLayout>
  );
}
