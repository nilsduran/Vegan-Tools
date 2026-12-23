/**
 * @file embedded-project.mjs
 * @description An empty project in memory: a real Postgres (PGlite) with this repository's migrations. Every copy is
 * restored here before it is called good. Nothing leaves the computer.
 */

import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";

const MIGRATIONS = new URL("../../../supabase/migrations/", import.meta.url);

export async function createDatabase() {
  const db = new PGlite();
  // What Supabase provides before the first migration.
  await db.exec(`
    create role anon; create role authenticated; create role service_role bypassrls;
    create schema auth;
    create table auth.users (id uuid primary key);
    create function auth.uid() returns uuid language sql as 'select null::uuid';
    create function auth.role() returns text language sql as $$select 'service_role'::text$$;
    create schema storage;
    create table storage.buckets (
      id text primary key, name text, public boolean, file_size_limit bigint, allowed_mime_types text[]
    );
    create table public.spatial_ref_sys (id int);
  `);
  for (const file of readdirSync(MIGRATIONS).filter((name) => name.endsWith(".sql")).sort()) {
    const sql = readFileSync(new URL(file, MIGRATIONS), "utf8")
      // PostGIS is not in the embedded build, and 202611180001 removes it anyway.
      .replace(/^\s*(create|drop) extension.*$/gim, "")
      .replace(/^\s*location geography.*$/gim, "")
      .replace(/^.*idx_venues_location.*$/gim, "");
    await db.exec(sql);
  }
  await db.exec("drop table public.spatial_ref_sys");
  return db;
}

/** `dataDir` is a dump of another embedded project: loading it is much faster than running the migrations again. */
export async function embeddedProject({ dataDir } = {}) {
  const db = dataDir ? new PGlite({ loadDataDir: dataDir }) : await createDatabase();
  await db.exec("set timezone = 'UTC'");
  const accounts = [];
  const files = [];
  return {
    db,
    name: "prova",
    accounts: async () => accounts,
    async createAccount(account) {
      await db.query("insert into auth.users (id) values ($1)", [account.id]);
      accounts.push(account);
    },
    rows: async (table) => (await db.query(`select to_jsonb(t) as row from public.${table.name} t`)).rows.map(({ row }) => row),
    async restoreRows(table, rows) {
      await db.query("select public.restore_backup_rows($1, $2)", [table.name, JSON.stringify(rows)]);
    },
    files: async () => files,
    async upload(file, content) {
      files.push({ ...file, size: content.length });
    },
    close: () => db.close(),
  };
}
