import fs from "node:fs";
import path from "node:path";
import { fileURLToPath } from "node:url";
import { pool } from "./pool.js";

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const migrationsDir = path.resolve(__dirname, "../../db/migrations");

// The last migration that was already shipped (and therefore already ran,
// repeatedly, under the old unconditional-rerun behavior below) before
// schema_migrations tracking was introduced. Only files up to and including
// this one are safe to backfill as "already applied" without running them —
// anything newer must still execute for real on a database that predates it.
const LAST_PRE_TRACKING_MIGRATION = "022_subscription_period_end.sql";

async function run() {
  await pool.query('CREATE EXTENSION IF NOT EXISTS pgcrypto;');

  const { rows: existingTable } = await pool.query(`
    SELECT
      to_regclass('public.schema_migrations') IS NOT NULL AS tracking_exists,
      to_regclass('public.users') IS NOT NULL AS schema_exists;
  `);
  // The backfill below must only run on a database that predates migration
  // tracking — i.e. one that already has the schema. Keying it solely on
  // "schema_migrations is missing" was wrong for a *brand new* database,
  // where that's also true: every migration up to 022 got marked applied
  // without ever running, and the first real one to execute (023) then died
  // with `relation "users" does not exist`.
  //
  // That made it impossible to bootstrap an empty database at all — which
  // matters beyond local setup, because Render's free Postgres expires after
  // 30 days, and the replacement would have failed this way on first deploy.
  const isPreTrackingDatabase = !existingTable[0].tracking_exists && existingTable[0].schema_exists;

  await pool.query(`
    CREATE TABLE IF NOT EXISTS schema_migrations (
      filename TEXT PRIMARY KEY,
      applied_at TIMESTAMPTZ NOT NULL DEFAULT now()
    );
  `);

  const files = fs.readdirSync(migrationsDir).filter((f) => f.endsWith(".sql")).sort();

  if (isPreTrackingDatabase) {
    // This table didn't exist before, which means every migration up to
    // this point has already been applied (they ran unconditionally on
    // every deploy). Backfill them as applied instead of re-running them —
    // re-running destructive ones (e.g. 018/019, which reset every user's
    // plan back to 'free') would wipe real subscriber state one more time.
    const preTrackingFiles = files.filter((f) => f <= LAST_PRE_TRACKING_MIGRATION);
    console.log(`Bootstrapping schema_migrations: marking ${preTrackingFiles.length} pre-existing migration(s) as already applied.`);
    for (const file of preTrackingFiles) {
      await pool.query(
        'INSERT INTO schema_migrations (filename) VALUES ($1) ON CONFLICT DO NOTHING;',
        [file]
      );
    }
  }

  const { rows } = await pool.query('SELECT filename FROM schema_migrations;');
  const applied = new Set(rows.map((r) => r.filename));
  for (const file of files) {
    if (applied.has(file)) continue;
    const sql = fs.readFileSync(path.join(migrationsDir, file), "utf8");
    console.log(`Applying migration: ${file}`);
    await pool.query('BEGIN');
    try {
      await pool.query(sql);
      await pool.query('INSERT INTO schema_migrations (filename) VALUES ($1);', [file]);
      await pool.query('COMMIT');
    } catch (err) {
      await pool.query('ROLLBACK');
      throw err;
    }
  }
  console.log("Migrations complete.");
  await pool.end();
}

run().catch((err) => {
  console.error("Migration failed:", err);
  process.exit(1);
});
