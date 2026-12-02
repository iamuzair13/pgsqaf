/**
 * Verify that migrations 0007/0008 landed correctly.
 * Read-only checks — enums, tables, columns, constraints, indexes, backfill.
 * Usage: npx tsx scripts/verify-workflow-migration.ts
 */
import { config } from "dotenv"
import { resolve } from "path"
config({ path: resolve(process.cwd(), ".env.local") })
import { Pool } from "pg"

const pool = new Pool({ connectionString: process.env.DATABASE_URL, max: 1 })

async function main() {
  const enums = await pool.query(
    `SELECT t.typname, e.enumlabel
     FROM pg_type t JOIN pg_enum e ON e.enumtypid = t.oid
     WHERE t.typname IN ('submission_status','review_stage','review_decision')
     ORDER BY t.typname, e.enumsortorder`
  )
  console.log("ENUMS:")
  for (const r of enums.rows) console.log(`  ${r.typname}: ${r.enumlabel}`)

  const tables = await pool.query(
    `SELECT table_name FROM information_schema.tables
     WHERE table_schema = 'public'
       AND table_name IN ('users','submission_reviews')
     ORDER BY 1`
  )
  console.log("TABLES:", tables.rows.map((r) => r.table_name).join(", "))

  const cols = await pool.query(
    `SELECT column_name, is_nullable FROM information_schema.columns
     WHERE table_name = 'submissions'
       AND column_name IN ('faculty_id','department_id','current_stage',
                           'review_round','returned_at','approved_at','submitted_at')
     ORDER BY 1`
  )
  console.log(
    "SUBMISSION COLS:",
    cols.rows.map((r) => `${r.column_name}(${r.is_nullable})`).join(", ")
  )

  const checks = await pool.query(
    `SELECT conname FROM pg_constraint
     WHERE conrelid IN ('submissions'::regclass, 'users'::regclass,
                        'submission_reviews'::regclass)
       AND contype IN ('c','u')
     ORDER BY 1`
  )
  console.log("CHECKS:", checks.rows.map((r) => r.conname).join(", "))

  const idx = await pool.query(
    `SELECT indexname FROM pg_indexes
     WHERE tablename IN ('users','submission_reviews','submissions')
       AND indexname NOT LIKE '%pkey%'
     ORDER BY 1`
  )
  console.log("INDEXES:", idx.rows.map((r) => r.indexname).join(", "))

  const backfill = await pool.query(
    `SELECT status, current_stage, review_round, COUNT(*)::text AS c
     FROM submissions GROUP BY 1,2,3 ORDER BY 1,2`
  )
  console.log("SUBMISSION STATUS:", JSON.stringify(backfill.rows))

  const routing = await pool.query(
    `SELECT COUNT(*)::text AS total,
            COUNT(faculty_id)::text AS fac_resolved,
            COUNT(department_id)::text AS dept_resolved
     FROM submissions`
  )
  console.log("ROUTING RESOLUTION:", JSON.stringify(routing.rows))
}

main()
  .then(() => pool.end())
  .catch((e) => {
    console.error(e)
    process.exit(1)
  })
