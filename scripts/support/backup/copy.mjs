/**
 * @file copy.mjs
 * @description Makes a copy of a project's data in a folder, and puts a copy back. A "project" is either the real one
 * (supabase-project.mjs) or an embedded database (embedded-project.mjs): both go through the same code, so proving a
 * copy in the embedded one proves the steps that a real restore follows. Messages are in Catalan: Nils reads them.
 */

import { mkdir, readdir, readFile, rm, writeFile } from "node:fs/promises";
import { dirname, join } from "node:path";
import { isDeepStrictEqual } from "node:util";

/**
 * Every table of the public schema, parents before children.
 * - key: primary key.
 * - person: whose row it is. Without the account, the row is not restored (they deleted it).
 * - author: optional reference to an account. Without the account, it is left empty.
 */
export const TABLES = [
  { name: "products", key: ["gtin"] },
  { name: "product_revisions", key: ["id"] },
  { name: "product_evidence", key: ["id"], author: "reviewer_id" },
  { name: "open_food_facts_cache", key: ["gtin"] },
  { name: "restaurant_menu_cache", key: ["restaurant_key"] },
  { name: "menus", key: ["id"], author: "owner_id" },
  { name: "audit_events", key: ["id"], author: "actor_id" },
  { name: "venues", key: ["id"] },
  { name: "venue_events", key: ["id"] },
  { name: "venue_closure_reports", key: ["venue_id", "user_id"], person: "user_id" },
  { name: "community_edits", key: ["id"], author: "user_id" },
  { name: "dish_reports", key: ["id"] },
  { name: "venue_external_mappings", key: ["provider", "external_id"] },
  { name: "restaurant_reviews", key: ["id"], person: "user_id" },
  { name: "restaurant_visits", key: ["id"], person: "user_id" },
  { name: "dish_hearts", key: ["user_id", "restaurant_id", "dish"], person: "user_id" },
  { name: "user_top4", key: ["user_id"], person: "user_id" },
  { name: "usage_counters", key: ["day", "metric"] },
];

/** Name of the Storage files in the --taules option. */
export const FILES = "fitxers";

const UNFINISHED = "INCOMPLETA.txt";
const MAX_REQUEST = 500_000;

export const rowId = (table, row) => JSON.stringify(table.key.map((column) => row[column]));
const filePath = (folder, file) => join(folder, "files", file.bucket, file.path);

export async function inBatches(items, size, work) {
  const results = [];
  for (let i = 0; i < items.length; i += size) results.push(...(await Promise.all(items.slice(i, i + size).map(work))));
  return results;
}

// ── Copy ────────────────────────────────────────────────────────────────

/**
 * Saves everything in a new folder inside `parent`. Any gap is a problem, never a warning: the folder keeps
 * INCOMPLETA.txt, which restore refuses. It is written first, so a copy cut short is marked too.
 */
export async function backup(project, parent, { proveIn, suffix = "" }) {
  const now = new Date();
  const localTime = new Date(now.getTime() - now.getTimezoneOffset() * 60_000).toISOString().slice(0, 19);
  const folder = join(parent, `${localTime.replace("T", "_").replaceAll(":", "-")}${suffix}`);
  await mkdir(parent, { recursive: true });
  await mkdir(folder);
  await writeFile(join(folder, UNFINISHED), "La còpia no ha acabat. No serveix per restaurar.\n");
  await mkdir(join(folder, "tables"));

  const problems = [];
  const attempt = async (what, work) => {
    try {
      return await work();
    } catch (error) {
      problems.push(`${what}: ${error.message}`);
      return undefined;
    }
  };
  const save = (name, value) => writeFile(join(folder, name), JSON.stringify(value, null, 1));

  await attempt("Llista de taules", async () => {
    const known = TABLES.map((table) => table.name);
    const unknown = (await project.tableNames()).filter((name) => !known.includes(name));
    if (unknown.length) throw new Error(`no es copien ${unknown.join(", ")}; cal afegir-les a TABLES (scripts/support/backup/copy.mjs)`);
  });

  // Children before parents: a row added meanwhile cannot end up without the one it points to.
  const counts = {};
  for (const table of [...TABLES].reverse()) {
    const rows = await attempt(`Taula ${table.name}`, () => project.rows(table));
    if (!rows) continue;
    counts[table.name] = rows.length;
    await save(join("tables", `${table.name}.json`), rows);
  }

  const accounts = await attempt("Comptes", () => project.accounts());
  if (accounts) await save("accounts.json", accounts);

  const files = (await attempt("Fitxers", () => project.files())) ?? [];
  await inBatches(files, 8, (file) =>
    attempt(`Fitxer ${file.bucket}/${file.path}`, async () => {
      if (!file.path.split("/").every((part) => /^[\w.-]+$/.test(part) && !/^\.+$/.test(part))) throw new Error("nom no vàlid");
      const content = await project.download(file);
      if (content.length !== file.size) throw new Error(`fa ${content.length} bytes i n'hauria de fer ${file.size}`);
      const path = filePath(folder, file);
      await mkdir(dirname(path), { recursive: true });
      await writeFile(path, content);
    }));

  const manifest = {
    note: "Conté dades personals (correus, visites). No la pengis enlloc. Instruccions: docs/backup.md",
    createdAt: now.toISOString(),
    project: project.name,
    accounts: accounts?.length,
    tables: Object.fromEntries(TABLES.map(({ name }) => [name, counts[name]])),
    files,
  };
  await save("manifest.json", manifest);

  // The proof: read it back from disk and restore it into an empty database.
  if (!problems.length) {
    await attempt("Prova de restauració", async () => {
      const empty = await proveIn();
      try {
        const { clashes } = await restore(await readCopy(folder, { finished: false }), empty, { withAccounts: true });
        if (clashes.length) throw new Error(`hi ha files que xoquen entre elles: ${clashes.join(", ")}`);
      } finally {
        await empty.close();
      }
    });
  }

  if (problems.length) await writeFile(join(folder, UNFINISHED), `Aquesta còpia no serveix per restaurar:\n- ${problems.join("\n- ")}\n`);
  else await rm(join(folder, UNFINISHED));
  return { folder, manifest, problems };
}

/**
 * Deletes the copies in `parent` older than 90 days, the "three months at most" of the privacy policy: a deleted account
 * is still in them. Only folders named like a copy and with a copy inside; anything else there is left alone.
 */
export async function deleteOldCopies(parent, now = new Date()) {
  const deleted = [];
  for (const entry of await readdir(parent, { withFileTypes: true })) {
    const name = entry.isDirectory() && entry.name.match(/^(\d{4}-\d{2}-\d{2})_(\d{2})-(\d{2})-(\d{2})(_abans-de-restaurar)?$/);
    if (!name || !(now - new Date(`${name[1]}T${name[2]}:${name[3]}:${name[4]}`) > 90 * 24 * 60 * 60 * 1000)) continue;
    const inside = await readdir(join(parent, entry.name));
    if (!inside.includes("manifest.json") && !inside.includes(UNFINISHED)) continue;
    await rm(join(parent, entry.name), { recursive: true, maxRetries: 5 });
    deleted.push(entry.name);
  }
  return deleted;
}

export async function readCopy(folder, { finished = true } = {}) {
  const read = async (name) => JSON.parse(await readFile(join(folder, name), "utf8"));
  if (finished) {
    const reason = await readFile(join(folder, UNFINISHED), "utf8").catch(() => undefined);
    if (reason !== undefined) throw new Error(`${folder}\n${reason}`);
  }
  const manifest = await read("manifest.json").catch(() => {
    throw new Error(`No hi ha cap còpia a ${folder}`);
  });
  const copy = { folder, manifest, accounts: await read("accounts.json"), tables: {} };
  if (copy.accounts.length !== manifest.accounts) throw new Error("accounts.json no té els comptes que diu el manifest");
  for (const { name } of TABLES) {
    // A table created after the copy was made.
    if (manifest.tables[name] === undefined) continue;
    copy.tables[name] = await read(join("tables", `${name}.json`));
    if (copy.tables[name].length !== manifest.tables[name]) throw new Error(`tables/${name}.json no té les files que diu el manifest`);
  }
  return copy;
}

// ── Restore ─────────────────────────────────────────────────────────────

/**
 * What differs between a copy and a project. Without `withAccounts`, an account of the copy that no longer exists is
 * taken as deleted by its owner: neither the account nor their reviews, visits and Top 4 come back.
 */
export async function compare(copy, project, { withAccounts = false, only } = {}) {
  const absentTables = only?.filter((name) => name !== FILES && !copy.tables[name]);
  if (absentTables?.length) throw new Error(`Aquesta còpia no té ${absentTables.join(", ")}: és d'abans que existís.`);

  const current = await project.accounts();
  const ids = new Set(current.map((account) => account.id));
  const emails = new Set(current.map((account) => account.email).filter(Boolean));
  const absent = copy.accounts.filter((account) => !ids.has(account.id));
  // Someone who signed up again with the same address has a new account; the old one cannot come back.
  const accounts = withAccounts ? absent.filter((account) => !emails.has(account.email)) : [];
  const gone = new Set(absent.filter((account) => !accounts.includes(account)).map((account) => account.id));

  const tables = [];
  for (const table of TABLES) {
    const saved = copy.tables[table.name];
    if (!saved || (only && !only.includes(table.name))) continue;
    const rows = saved
      .filter((row) => !(table.person && gone.has(row[table.person])))
      .map((row) => (table.author && gone.has(row[table.author]) ? { ...row, [table.author]: null } : row));
    const now = new Map((await project.rows(table)).map((row) => [rowId(table, row), row]));
    const missing = rows.filter((row) => !now.has(rowId(table, row)));
    // Only the columns of the copy: a later migration may have added others.
    const differs = (row, other) => Object.entries(row).some(([column, value]) => !isDeepStrictEqual(other[column], value));
    const changed = rows.filter((row) => now.has(rowId(table, row)) && differs(row, now.get(rowId(table, row))));
    tables.push({ table, missing, changed, onlyNow: now.size - (rows.length - missing.length), ofGone: saved.length - rows.length });
  }

  let files = [];
  if (!only || only.includes(FILES)) {
    const now = new Set((await project.files()).map((file) => `${file.bucket}/${file.path}/${file.size}`));
    files = copy.manifest.files.filter((file) => !now.has(`${file.bucket}/${file.path}/${file.size}`));
  }
  return { accounts, gone: gone.size, tables, files };
}

/** Splits rows into requests of a reasonable size. */
function* requests(rows) {
  let part = [];
  let size = 0;
  for (const row of rows) {
    const length = JSON.stringify(row).length;
    if (part.length && size + length > MAX_REQUEST) {
      yield part;
      part = [];
      size = 0;
    }
    part.push(row);
    size += length;
  }
  if (part.length) yield part;
}

/**
 * Applies the differences and compares again: it only ends well if nothing of the copy is missing, except the rows it
 * returns as `clashes`. Those could not go back because another row has their place, such as a review that its author
 * deleted and wrote again.
 */
export async function restore(copy, project, options = {}) {
  const plan = await compare(copy, project, options);
  for (const account of plan.accounts) await project.createAccount(account);

  const clashes = [];
  for (const { table, missing, changed } of plan.tables) {
    /** False if another row has the place of one of these (Postgres error 23505). */
    const put = async (rows) => {
      try {
        await project.restoreRows(table, rows);
        return true;
      } catch (error) {
        if (error.code === "23505") return false;
        throw new Error(`Taula ${table.name}: ${error.message}`);
      }
    };
    let waiting = [];
    for (const rows of requests([...missing, ...changed])) if (!(await put(rows))) waiting.push(...rows);
    // One by one, and again while it helps: the place may be taken by a row that has not gone back to its own yet.
    for (let before = Infinity; waiting.length && waiting.length < before; ) {
      before = waiting.length;
      const still = [];
      for (const row of waiting) if (!(await put([row]))) still.push(row);
      waiting = still;
    }
    clashes.push(...waiting.map((row) => `${table.name} ${rowId(table, row)}`));
  }
  await inBatches(plan.files, 8, async (file) => project.upload(file, await readFile(filePath(copy.folder, file))));

  const left = await compare(copy, project, options);
  const wrong = left.tables
    .map(({ table, missing, changed }) => [table.name, [...missing, ...changed].filter((row) => !clashes.includes(`${table.name} ${rowId(table, row)}`)).length])
    .filter(([, count]) => count > 0)
    .map(([name, count]) => `${name} (${count} files)`);
  if (left.accounts.length) wrong.push(`comptes (${left.accounts.length})`);
  if (left.files.length) wrong.push(`fitxers (${left.files.length})`);
  if (wrong.length) throw new Error(`després de restaurar, encara no és igual que la còpia: ${wrong.join(", ")}`);
  return { clashes };
}
