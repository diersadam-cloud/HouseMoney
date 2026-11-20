import pg from "pg";

/** Reset shared rate-limit counters so repeated local runs don't trip the (working) limits. */
export default async function globalSetup() {
  const pool = new pg.Pool({ connectionString: process.env.DATABASE_URL ?? "postgresql://postgres:postgres@127.0.0.1:54322/postgres" });
  await pool.query("delete from public.rate_limit_hits");
  await pool.end();
}
