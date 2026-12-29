/**
 * @file backup.test.ts
 * @description scripts/backup.mjs, copying and restoring, run as Nils runs it, against a made-up project: an embedded
 * Postgres with this repository's migrations behind the parts of Supabase's HTTP API that the scripts use.
 */

import { spawn } from "node:child_process";
import { cpSync, existsSync, mkdirSync, mkdtempSync, readdirSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer, type IncomingMessage, type Server } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, beforeAll, describe, expect, it, type TestContext } from "vitest";
// @ts-expect-error Plain JavaScript modules.
import { deleteOldCopies, TABLES } from "./backup/copy.mjs";
// @ts-expect-error Plain JavaScript modules.
import { embeddedProject } from "./backup/embedded-project.mjs";

type Row = Record<string, unknown>;
type Table = { name: string; key: string[] };
type StoredFile = { content: Buffer; mimeType: string };
type Account = { id: string; email: string; [field: string]: unknown };

const SCRIPT = resolve(import.meta.dirname, "../backup.mjs");
const SECRET = "made-up-secret-key";
const ANA = "aaaaaaaa-aaaa-4aaa-8aaa-aaaaaaaaaaaa";
const BIEL = "bbbbbbbb-bbbb-4bbb-8bbb-bbbbbbbbbbbb";
const MENU = "cccccccc-cccc-4ccc-8ccc-cccccccccccc";
const VISITS = 450;

/** Made-up data. Every table needs some: an empty one would prove nothing. */
const SEED = `
  insert into auth.users (id) values ('${ANA}'), ('${BIEL}');
  insert into products (gtin, product_name, payload) values ('12345678', 'Galetes d''avena', '{"score": 41.385063, "tags": ["ñ", "🌱"]}');
  insert into product_revisions (id, gtin, revision, assurance, reason, classifier_version, matched_ingredients)
    values ('11111111-1111-4111-8111-111111111111', '12345678', 1, 'high', 'prova', '1', '{"llet, en pols","ou"}');
  insert into product_evidence (revision_id, source_type, source_name, captured_at, reviewer_id)
    values ('11111111-1111-4111-8111-111111111111', 'photo', 'prova', now(), '${ANA}');
  insert into open_food_facts_cache (gtin, payload, expires_at) values ('12345678', '{"a": null}', now());
  insert into restaurant_menu_cache (restaurant_key, restaurant, menu) values ('node-1', '{"name": "Roots"}', '{"sections": []}');
  insert into menus (id, owner_id, edit_token_hash, status, public_slug) values ('${MENU}', '${BIEL}', 'hash', 'published', 'roots');
  insert into audit_events (actor_id, entity_type, entity_id, action) values ('${ANA}', 'menu', '1', 'publish');
  insert into venues (id, name, address, city_hub, latitude, longitude, rating, tags) values
    ('roots', 'Roots', 'Carrer Inventat, 1, Barcelona', 'barcelona', 41.3850639, 2.1734035, 4.50, '{"tapes","sense gluten"}'),
    ('fulla', 'Fulla', 'Carrer Inventat, 2, Barcelona', 'barcelona', 41.4, 2.2, null, '{}');
  insert into venue_events (venue_id, event_type, actor_id, payload) values
    ('roots', 'created', '${ANA}', '{}'), ('roots', 'edited', '${BIEL}', '{"name": "Roots"}'), ('fulla', 'created', '${ANA}', '{}');
  delete from venue_events where id = 2;
  insert into venue_closure_reports (venue_id, user_id) values ('fulla', '${ANA}');
  insert into community_edits (place_id, place_name, latitude, longitude, user_id, changes) values
    ('node-1', 'Roots', 41.3850639, 2.1734035, '${ANA}', '{"closed": true}');
  insert into dish_reports (place_id, place_name, menu_id, section, dish, verdict) values ('node-1', 'Roots', '${MENU}', 'Tapes', 'Croquetes', 'vegan');
  insert into venue_external_mappings (provider, external_id, venue_id) values ('osm', 'node-1', 'roots');
  insert into restaurant_reviews (restaurant_id, user_id, user_name, leaves_score, comment) values
    ('roots', '${ANA}', '@ana', 5, 'Línia 1' || chr(10) || 'Línia 2'), ('roots', '${BIEL}', '@biel', 3, '');
  insert into restaurant_visits (user_id, restaurant_id, restaurant_name, visit_date, rating, dishes_tried)
    select case when n % 2 = 0 then '${ANA}' else '${BIEL}' end, 'roots', 'Roots', date '2025-01-01' + n, 4.5, '{"Canelons"}'
    from generate_series(1, ${VISITS}) n;
  insert into dish_hearts (visit_id, user_id, restaurant_id, dish)
    select id, '${ANA}', 'roots', 'Canelons' from restaurant_visits where user_id = '${ANA}' limit 1;
  insert into user_top4 (user_id, restaurants) values ('${ANA}', '[{"id": "roots"}]');
  insert into usage_counters (day, metric, count) values ('2026-12-20', 'menus.cache.hit', 41);
`;

/** A made-up Supabase project. `faults` breaks it in the ways a real one could be broken. */
async function fakeSupabase(dataDir: Blob, { empty = false } = {}) {
  const { db, close } = await embeddedProject({ dataDir });
  const accounts: Account[] = [];
  const files = new Map<string, StoredFile>();
  const faults: { hidden?: string; extra?: string; truncated?: string; newColumn?: string; shifted?: string; twins?: boolean; badFile?: boolean; storageDown?: boolean } = {};
  if (!empty) {
    for (const [id, name] of [[ANA, "ana"], [BIEL, "biel"]] as const) {
      accounts.push({ id, email: `${name}@example.test`, email_confirmed_at: "2026-01-01T00:00:00Z", user_metadata: { user_name: `@${name}` }, app_metadata: { provider: "google" }, last_sign_in_at: "2026-12-01T00:00:00Z" });
    }
    for (let i = 0; i < 3; i += 1) files.set(`${MENU}/foto-${i}.jpg`, { content: Buffer.from([0, 255, i]), mimeType: "image/jpeg" });
    files.set("eeeeeeee/carta.txt", { content: Buffer.from("Canelons"), mimeType: "text/plain" });
  }

  const primaryKeys: Table[] = TABLES;
  /** With the API's role, so a missing grant fails here as it does in Supabase. */
  const asApi = (sql: string, params: unknown[] = []): Promise<{ rows: Array<{ row: Row; total: number }> }> =>
    db.transaction(async (transaction: { exec: (sql: string) => Promise<unknown>; query: (sql: string, params: unknown[]) => Promise<never> }) => {
      await transaction.exec("set local role service_role");
      return transaction.query(sql, params);
    });
  const body = async (request: IncomingMessage) => Buffer.concat(await Array.fromAsync(request));

  async function answer(request: IncomingMessage): Promise<{ status?: number; headers?: Record<string, string>; json?: unknown; raw?: Buffer }> {
    const url = new URL(request.url!, "http://localhost");
    const path = decodeURIComponent(url.pathname);
    if (request.headers.apikey !== SECRET) return { status: 401, json: { message: "Invalid API key" } };

    if (path === "/rest/v1/") {
      const definitions = Object.fromEntries([...primaryKeys.map(({ name }) => name), ...(faults.extra ? [faults.extra] : [])].map((name) => [name, {}]));
      return { json: { definitions } };
    }
    if (path === "/rest/v1/rpc/restore_backup_rows") {
      const { p_table, p_rows } = JSON.parse(String(await body(request))) as { p_table: string; p_rows: Row[] };
      await asApi("select public.restore_backup_rows($1, $2)", [p_table, JSON.stringify(p_rows)]);
      return { status: 204 };
    }
    if (path.startsWith("/rest/v1/")) {
      const name = path.slice("/rest/v1/".length);
      if (faults.hidden === name) return { status: 403, json: { code: "42501", message: `permission denied for table ${name}` } };
      const order = url.searchParams.get("order")!.split(",").map((column) => column.replace(".asc", "")).join(", ");
      // Like the real one, a request for more than 100 rows gets 100, and nothing says that some are missing.
      const limit = Math.min(Number(url.searchParams.get("limit")), 100);
      const offset = Number(url.searchParams.get("offset"));
      const total = Number((await asApi(`select count(*) as total from ${name}`)).rows[0]!.total);
      // As if a row already read had been deleted, and another added further on.
      const moved = faults.shifted === name && offset > 0 ? 1 : 0;
      const { rows } = await asApi(`select to_jsonb(t) as row from ${name} t order by ${order} limit ${limit} offset ${offset + moved}`);
      if (faults.twins && name === "restaurant_visits" && offset === 0) rows[1]!.row = { ...rows[0]!.row, id: rows[1]!.row.id };
      const shown = faults.truncated === name && offset > 0 ? [] : rows.map(({ row }: { row: Row }) => (faults.newColumn === name ? { ...row, new_column: 1 } : row));
      return { status: 206, headers: { "content-range": `${shown.length ? `${offset}-${offset + shown.length - 1}` : "*"}/${total}` }, json: shown };
    }
    if (path === "/auth/v1/admin/users" && request.method === "POST") {
      const { id, email, email_confirm, user_metadata, app_metadata } = JSON.parse(String(await body(request)));
      await db.query("insert into auth.users (id) values ($1)", [id]);
      accounts.push({ id, email, email_confirmed_at: email_confirm ? "now" : undefined, user_metadata, app_metadata });
      return { json: accounts.at(-1) };
    }
    if (path === "/auth/v1/admin/users") {
      const page = Number(url.searchParams.get("page"));
      // One account per page, to go through several.
      return { json: { users: accounts.slice(page - 1, page) }, headers: { "x-total-count": String(accounts.length), link: '</admin/users?page=1>; rel="last"' } };
    }
    if (path === "/storage/v1/bucket") return faults.storageDown ? { status: 500, json: { message: "Storage is down" } } : { json: [{ id: "menu-sources", name: "menu-sources" }] };
    if (path === "/storage/v1/object/list/menu-sources") {
      const { prefix, limit, offset } = JSON.parse(String(await body(request)));
      const start = prefix ? `${prefix}/` : "";
      const entries = new Map<string, unknown>();
      for (const [name, file] of files) {
        if (!name.startsWith(start)) continue;
        const [first, ...rest] = name.slice(start.length).split("/");
        entries.set(first!, rest.length
          ? { name: first, id: null, metadata: null }
          : { name: first, id: name, metadata: { size: file.content.length + (faults.badFile ? 1 : 0), mimetype: file.mimeType } });
      }
      return { json: [...entries.values()].slice(offset, offset + Math.min(limit, 2)) };
    }
    const file = path.replace("/storage/v1/object/menu-sources/", "");
    if (request.method === "GET") return { raw: files.get(file)!.content };
    files.set(file, { content: await body(request), mimeType: request.headers["content-type"]! });
    return { json: { Key: file } };
  }

  const server: Server = createServer((request, response) => {
    answer(request)
      .catch(({ code, message }: { code?: string; message: string }) => ({ status: code === "23505" ? 409 : 400, json: { code, message }, headers: undefined, raw: undefined }))
      .then(({ status = 200, headers = {}, json, raw }) => {
        response.writeHead(status, { ...(json === undefined ? {} : { "content-type": "application/json" }), ...headers });
        response.end(raw ?? (json === undefined ? undefined : JSON.stringify(json)));
      });
  });
  await new Promise<void>((ready) => server.listen(0, "127.0.0.1", ready));
  const snapshot = async () => {
    const tables: Record<string, Row[]> = {};
    for (const { name, key } of primaryKeys) {
      tables[name] = (await db.query(`select to_jsonb(t) as row from ${name} t order by ${key.join(", ")}`)).rows.map(({ row }: { row: Row }) => row);
    }
    return { tables, files: Object.fromEntries([...files].sort(([a], [b]) => a.localeCompare(b))) };
  };
  return {
    url: `http://127.0.0.1:${(server.address() as AddressInfo).port}`,
    db, accounts, files, faults, snapshot,
    async close() {
      server.closeAllConnections();
      await new Promise((done) => server.close(done));
      await close();
    },
  };
}

type Fake = Awaited<ReturnType<typeof fakeSupabase>>;

/** Runs the script as from a terminal, with its own home folder. */
function run(home: string, project: Fake, args: string[], { answer = "", key = SECRET } = {}) {
  return new Promise<{ code: number | null; out: string }>((done) => {
    const child = spawn(process.execPath, [SCRIPT, ...args], {
      cwd: home,
      env: { ...process.env, HOME: home, USERPROFILE: home, SUPABASE_URL: project.url, SUPABASE_SECRET_KEY: key },
    });
    let out = "";
    child.stdout.on("data", (chunk) => (out += chunk));
    child.stderr.on("data", (chunk) => (out += chunk));
    child.stdin.end(`${answer}\n`);
    child.on("close", (code) => done({ code, out }));
  });
}

const copies = (home: string) => {
  const parent = join(home, "VeganTools-copies");
  return existsSync(parent) ? readdirSync(parent).sort().map((name) => join(parent, name)) : [];
};

describe("backup and restore", () => {
  let home: string;
  let copy: string;
  let migrated: Blob;
  let seeded: Blob;
  let source: Fake;
  let original: Awaited<ReturnType<Fake["snapshot"]>>;
  let backupOutput: { code: number | null; out: string };

  beforeAll(async () => {
    home = mkdtempSync(join(tmpdir(), "backup-"));
    const template = await embeddedProject();
    migrated = await template.db.dumpDataDir("none");
    await template.db.exec(SEED);
    seeded = await template.db.dumpDataDir("none");
    await template.close();
    source = await fakeSupabase(seeded);
    original = await source.snapshot();
    backupOutput = await run(home, source, ["copia"]);
    copy = copies(home)[0]!;
  }, 90_000);

  afterAll(async () => {
    await source.close();
    rmSync(home, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
  });

  /** Each test has its own project and home folder, so they can run at the same time. */
  async function open({ onTestFinished }: TestContext, options?: { empty: boolean }) {
    const target = await fakeSupabase(options?.empty ? migrated : seeded, options);
    const targetHome = mkdtempSync(join(tmpdir(), "backup-target-"));
    onTestFinished(async () => {
      await target.close();
      rmSync(targetHome, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 });
    });
    const restoreInto = (args: string[] = [], { answer = "127", from = copy } = {}) => run(targetHome, target, ["restaura", from, ...args], { answer });
    return { target, targetHome, restoreInto };
  }

  describe("the copy", () => {
    it("has every row, account and file, beyond the row limit of a request", () => {
      expect(backupOutput.out).toContain("Còpia completa, i provada");
      expect(backupOutput.code).toBe(0);
      const manifest = JSON.parse(readFileSync(join(copy, "manifest.json"), "utf8"));
      expect(manifest.tables).toEqual(Object.fromEntries(Object.entries(original.tables).map(([name, rows]) => [name, rows.length])));
      expect(manifest.tables.restaurant_visits).toBe(VISITS);
      expect(manifest).toMatchObject({ accounts: 2 });
      expect(manifest.files).toHaveLength(4);
      expect(readFileSync(join(copy, "files/menu-sources", MENU, "foto-2.jpg"))).toEqual(Buffer.from([0, 255, 2]));
    });

    it("keeps only what is needed to create an account again", () => {
      const [account] = JSON.parse(readFileSync(join(copy, "accounts.json"), "utf8"));
      expect(account).toMatchObject({ id: ANA, email: "ana@example.test" });
      expect(account).not.toHaveProperty("last_sign_in_at");
    });
  });

  it("deletes copies older than 90 days, and nothing else", async () => {
    const parent = mkdtempSync(join(tmpdir(), "backup-old-"));
    try {
      const folder = (name: string, file: string) => {
        mkdirSync(join(parent, name));
        writeFileSync(join(parent, name, file), "{}");
      };
      folder("2026-01-01_10-00-00", "manifest.json");
      folder("2026-01-02_10-00-00_abans-de-restaurar", "manifest.json");
      folder("2026-01-03_10-00-00", "INCOMPLETA.txt");
      folder("2026-01-04_10-00-00", "photo.jpg");
      folder("other", "manifest.json");
      folder("2026-03-03_10-00-00", "manifest.json");
      expect(await deleteOldCopies(parent, new Date("2026-06-01T09:00:00"))).toHaveLength(3);
      expect(readdirSync(parent).sort()).toEqual(["2026-01-04_10-00-00", "2026-03-03_10-00-00", "other"]);
    } finally {
      rmSync(parent, { recursive: true, force: true });
    }
  });

  describe("the list of tables", () => {
    it("is the one in the migrations, with made-up data in each and access for the API", async () => {
      const { rows } = await source.db.query(`
        select c.relname as name, array_agg(a.attname::text order by a.attname) as key,
          has_table_privilege('service_role', c.oid, 'select') and has_table_privilege('service_role', c.oid, 'insert')
            and has_table_privilege('service_role', c.oid, 'update') and has_table_privilege('service_role', c.oid, 'delete') as granted
        from pg_class c join pg_index i on i.indrelid = c.oid and i.indisprimary
        join pg_attribute a on a.attrelid = c.oid and a.attnum = any (i.indkey)
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' group by c.oid, c.relname order by c.relname`);
      const listed = (TABLES as Table[]).map(({ name, key }) => ({ name, key: [...key].sort(), granted: true })).sort((a, b) => (a.name < b.name ? -1 : 1));
      // A new table needs: a grant to service_role in its migration, a line in TABLES (copy.mjs) and a row in SEED.
      expect(rows).toEqual(listed);
      expect(Object.entries(original.tables).filter(([, tableRows]) => !tableRows.length)).toEqual([]);
    });
  });

  describe.concurrent("an incomplete copy", () => {
    it.for<[string, Fake["faults"], string]>([
      ["a table without access", { hidden: "usage_counters" }, "Taula usage_counters: permission denied"],
      ["a table nobody added to the list", { extra: "corrections" }, "no es copien corrections"],
      ["a table cut short", { truncated: "restaurant_visits" }, `només han arribat 100 files de ${VISITS}`],
      ["a column that a restore would lose", { newColumn: "venues" }, "Prova de restauració: després de restaurar, encara no és igual que la còpia: venues (2 files)"],
      ["a table that moves while it is read", { shifted: "restaurant_visits" }, "Taula restaurant_visits: ha canviat mentre es llegia"],
      ["rows that cannot be together", { twins: true }, "Prova de restauració: hi ha files que xoquen entre elles: restaurant_visits"],
      ["a file cut short", { badFile: true }, "fa 8 bytes i n'hauria de fer 9"],
      ["no Storage", { storageDown: true }, "Fitxers: Storage is down"],
    ])("fails and cannot be restored: %s", async ([, faults, message], context) => {
      const { target, targetHome, restoreInto } = await open(context);
      Object.assign(target.faults, faults);
      const result = await run(targetHome, target, ["copia"]);
      expect(result.out).toContain("LA CÒPIA NO ÉS COMPLETA");
      expect(result.out).toContain(message);
      expect(result.code).toBe(1);

      const restored = await restoreInto([], { from: copies(targetHome)[0]! });
      expect(restored.out).toContain("no serveix per restaurar");
      expect(restored.code).toBe(1);
    }, 60_000);

    it("asks for the key without showing it, and fails with the browser key", async (context) => {
      const { target, targetHome } = await open(context);
      const result = await run(targetHome, target, ["copia"], { key: "", answer: "public-key" });
      expect(result.out).toContain("Clau secreta");
      expect(result.out).not.toContain("public-key");
      expect(result.out).toContain("La clau ha de ser la secreta");
      expect(result.code).toBe(1);
    }, 60_000);

    it("does not save personal data inside a Git repository", async (context) => {
      const { target, targetHome } = await open(context);
      mkdirSync(join(targetHome, "repo/.git"), { recursive: true });
      const result = await run(targetHome, target, ["copia", join(targetHome, "repo/copies")]);
      expect(result.out).toContain("és dins d'un repositori de Git");
      expect(result.code).toBe(1);
      expect(existsSync(join(targetHome, "repo/copies"))).toBe(false);
    });
  });

  describe.concurrent("restoring", () => {
    it("brings everything back into an empty project", async (context) => {
      const { target, restoreInto } = await open(context, { empty: true });
      const result = await restoreInto(["--amb-comptes", "--aplica"]);
      expect(result.out).toContain("Restaurat, i comprovat");
      expect(result.code).toBe(0);

      expect(await target.snapshot()).toEqual(original);
      expect(target.accounts.map(({ id, email, user_metadata }) => ({ id, email, user_metadata }))).toEqual(
        source.accounts.map(({ id, email, user_metadata }) => ({ id, email, user_metadata })),
      );
      // The next event does not reuse a restored number.
      const next = await target.db.query("insert into venue_events (venue_id, event_type, actor_id) values ('roots', 'edited', 'x') returning id");
      expect(Number(next.rows[0].id)).toBe(4);
    }, 60_000);

    it("changes nothing without --aplica, or without confirming the project", async (context) => {
      const { target, restoreInto } = await open(context, { empty: true });
      const empty = await target.snapshot();
      expect((await restoreInto()).out).toContain("No s'ha canviat res");
      const refused = await restoreInto(["--aplica"], { answer: "un altre" });
      expect(refused.code).toBe(1);
      expect(await target.snapshot()).toEqual(empty);
    }, 60_000);

    it("undoes damage in the chosen tables, keeps what is new and does not bring back deleted accounts", async (context) => {
      const { target, targetHome, restoreInto } = await open(context);
      // Someone vandalises the places and moves three of Ana's visits, each to the day of the one before; Biel deletes
      // the account; Ana writes the review again.
      await target.db.exec(`
        update venues set name = 'Tancat', status = 'permanently_closed';
        delete from venues where id = 'fulla';
        insert into venues (id, name, address, city_hub, latitude, longitude) values ('nou', 'Nou', 'c', 'barcelona', 41, 2);
        delete from restaurant_reviews; delete from restaurant_visits where user_id = '${BIEL}'; delete from auth.users where id = '${BIEL}';
        insert into restaurant_reviews (restaurant_id, user_id, user_name, leaves_score, comment) values ('roots', '${ANA}', '@ana', 4, 'Nova');
        update restaurant_visits set visit_date = visit_date - 1000 where user_id = '${ANA}' and visit_date <= '2025-01-07';
        update restaurant_visits set visit_date = visit_date + 998 where user_id = '${ANA}' and visit_date <= '2025-01-07' and visit_date < '2024-01-01';
        update usage_counters set count = 99;
      `);
      target.accounts.splice(1, 1);

      const result = await restoreInto(["--taules", "venues,venue_events,venue_external_mappings,restaurant_reviews,restaurant_visits,menus", "--aplica"]);
      const { id: oldReview } = original.tables.restaurant_reviews!.find(({ user_id }) => user_id === ANA)!;
      expect(result.out).toMatch(new RegExp(`menys aquestes files.*\\n- restaurant_reviews \\["${oldReview}"\\]\\s*$`));
      expect(result.code).toBe(0);

      const { tables } = await target.snapshot();
      expect(tables.venues!.filter(({ id }) => id !== "nou")).toEqual(original.tables.venues);
      expect(tables.venues).toHaveLength(3);
      expect(tables.venue_events).toEqual(original.tables.venue_events);
      expect(tables.restaurant_reviews).toMatchObject([{ user_id: ANA, comment: "Nova" }]);
      expect(tables.restaurant_visits).toEqual(original.tables.restaurant_visits!.filter(({ user_id }) => user_id === ANA));
      expect(tables.menus).toMatchObject([{ id: MENU, owner_id: null }]);
      expect(tables.usage_counters).toMatchObject([{ count: 99 }]);
      expect(target.accounts).toHaveLength(1);
      // The state before restoring was saved too.
      expect(copies(targetHome)).toEqual([expect.stringMatching(/_abans-de-restaurar$/)]);
    }, 60_000);

    it("restores a copy made before a migration, without emptying the new columns", async (context) => {
      const { target, targetHome, restoreInto } = await open(context);
      // The same copy without two columns of venues, one of them not null, and without a table.
      const old = join(targetHome, "old");
      cpSync(copy, old, { recursive: true });
      const venues = JSON.parse(readFileSync(join(old, "tables/venues.json"), "utf8")) as Row[];
      writeFileSync(join(old, "tables/venues.json"), JSON.stringify(venues.map(({ tags: _tags, opening_hours: _hours, ...venue }) => venue)));
      const manifest = JSON.parse(readFileSync(join(old, "manifest.json"), "utf8"));
      delete manifest.tables.usage_counters;
      writeFileSync(join(old, "manifest.json"), JSON.stringify(manifest));
      await target.db.exec("update venues set name = 'Tancat', opening_hours = 'Mo-Su'; delete from venues where id = 'fulla'");

      const result = await restoreInto(["--taules", "venues", "--aplica"], { from: old });
      expect(result.out).toContain("les dades són iguals");
      expect((await target.snapshot()).tables.venues).toMatchObject([
        { id: "fulla", name: "Fulla", opening_hours: null, tags: [] },
        { id: "roots", name: "Roots", opening_hours: "Mo-Su", tags: ["tapes", "sense gluten"] },
      ]);

      const absent = await restoreInto(["--taules", "usage_counters", "--aplica"], { from: old });
      expect(absent.out).toContain("Aquesta còpia no té usage_counters");
      expect(absent.code).toBe(1);
    }, 60_000);

    it("refuses a copy that was edited", async (context) => {
      const { targetHome, restoreInto } = await open(context, { empty: true });
      const edited = join(targetHome, "edited");
      cpSync(copy, edited, { recursive: true });
      writeFileSync(join(edited, "tables/venues.json"), "[]");
      const result = await restoreInto(["--aplica"], { from: edited });
      expect(result.out).toContain("tables/venues.json no té les files que diu el manifest");
      expect(result.code).toBe(1);
    }, 60_000);
  });
});
