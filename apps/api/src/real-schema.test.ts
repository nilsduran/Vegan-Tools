/**
 * @file real-schema.test.ts
 * @description The Supabase stores against a real Postgres (embedded, in memory) with this repository's migrations.
 * The in-memory stores accept anything, so a column that does not exist or an id of the wrong type only failed in
 * production, where the error was ignored. Every table people write to needs a case here.
 */

import { readdirSync, readFileSync } from "node:fs";
import { PGlite } from "@electric-sql/pglite";
import { createClient, type SupabaseClient } from "@supabase/supabase-js";
import { createReviewRequestSchema, type RestaurantCandidate, type RestaurantReview, type RestaurantVisitLog } from "@vegan-tools/domain";
import { afterAll, beforeAll, beforeEach, describe, expect, it, vi } from "vitest";
import { CommunityEdits, DAILY_EDIT_LIMIT, SupabaseCommunityEditStore, type EditChanges } from "./community-edits.js";
import { DAILY_REPORT_LIMIT, SupabaseDishReportStore } from "./dish-reports.js";
import { databaseFetch, onRejectedWrite } from "./database-fetch.js";
import { SupabaseRestaurantReviewStore } from "./restaurant-review-store.js";
import { SupabaseRestaurantVisitStore } from "./restaurant-visit-store.js";
import { SupabaseRepository } from "./store.js";
import { UsageCounters } from "./usage-counters.js";

type Row = Record<string, unknown>;

const MIGRATIONS = new URL("../../../supabase/migrations/", import.meta.url);

async function createDatabase(): Promise<PGlite> {
  const db = new PGlite();
  // What Supabase provides before the first migration.
  await db.exec(`
    create role anon; create role authenticated; create role service_role;
    -- Until 30 October 2026 every new table was open to these two roles, and row policies did the rest.
    alter default privileges in schema public grant all on tables to anon, authenticated;
    alter default privileges in schema public grant all on sequences to anon, authenticated;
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
  return db;
}

/** The part of Supabase's REST API (PostgREST) that the stores use, as a fetch function. */
function restApi(db: PGlite): typeof fetch {
  const operators: Record<string, string> = { eq: "=", neq: "<>", gte: ">=", gt: ">", like: "like" };
  const notFilters = ["select", "order", "limit", "on_conflict", "columns"];

  return async (input, init = {}) => {
    const url = new URL(input instanceof Request ? input.url : input);
    const method = init.method ?? "GET";
    const headers = new Headers(init.headers);
    const table = url.pathname.replace("/rest/v1/", "");
    const args: unknown[] = [];
    const bind = (value: unknown) => {
      // Objects only go to jsonb columns; arrays of strings may be text[], which the driver handles.
      const json = value !== null && typeof value === "object" && !(Array.isArray(value) && value.every((v) => typeof v === "string"));
      args.push(json ? JSON.stringify(value) : value);
      return `$${args.length}`;
    };

    try {
      const filters = [...url.searchParams]
        .filter(([name]) => !notFilters.includes(name))
        .map(([column, filter]) => {
          if (filter === "is.null") return `"${column}" is null`;
          if (filter === "not.is.null") return `"${column}" is not null`;
          const dot = filter.indexOf(".");
          const operator = operators[filter.slice(0, dot)];
          if (!operator) throw new Error(`Filter not supported by this test: ${filter}`);
          return `"${column}" ${operator} ${bind(filter.slice(dot + 1))}`;
        });
      const where = filters.length ? ` where ${filters.join(" and ")}` : "";
      const columns = (url.searchParams.get("select") ?? "*")
        .split(",")
        .map((column) => (column === "*" ? column : `"${column}"`))
        .join(",");
      const prefer = headers.get("prefer") ?? "";
      const returning = prefer.includes("return=representation") ? ` returning ${columns}` : "";

      let sql: string;
      if (table.startsWith("rpc/")) {
        const params = Object.entries(JSON.parse(String(init.body)) as Row);
        sql = `select public.${table.slice(4)}(${params.map(([name, value]) => `${name} => ${bind(value)}`).join(",")})`;
      } else if (method === "GET") {
        const order = url.searchParams.get("order")?.replace(/\.(asc|desc).*/, " $1");
        sql = `select ${columns} from public.${table}${where}${order ? ` order by ${order}` : ""}`;
        // Supabase never returns more than 1,000 rows.
        sql += ` limit ${Math.min(Number(url.searchParams.get("limit") ?? 1_000), 1_000)}`;
      } else if (method === "DELETE") {
        sql = `delete from public.${table}${where}${returning}`;
      } else {
        const row = JSON.parse(String(init.body)) as Row;
        const names = Object.keys(row);
        if (method === "PATCH") {
          sql = `update public.${table} set ${names.map((name) => `"${name}" = ${bind(row[name])}`).join(",")}`;
          sql = `${sql}${where}${returning}`;
        } else {
          sql = `insert into public.${table} (${names.map((name) => `"${name}"`).join(",")})`;
          sql += ` values (${names.map((name) => bind(row[name])).join(",")})`;
          if (prefer.includes("merge-duplicates")) {
            const primaryKey = await db.query<{ names: string }>(
              `select string_agg(a.attname, ',') as names from pg_index i
               join pg_attribute a on a.attrelid = i.indrelid and a.attnum = any(i.indkey)
               where i.indrelid = 'public.${table}'::regclass and i.indisprimary`,
            );
            const target = url.searchParams.get("on_conflict") ?? primaryKey.rows[0]!.names;
            sql += ` on conflict (${target}) do update set ${names.map((name) => `"${name}" = excluded."${name}"`).join(",")}`;
          }
          sql += returning;
        }
      }

      const { rows } = await db.query<Row>(sql, args);
      if (table.startsWith("rpc/")) return Response.json(Object.values(rows[0]!)[0]);
      if (!headers.get("accept")?.includes("vnd.pgrst.object")) return Response.json(rows);
      return rows.length === 1
        ? Response.json(rows[0])
        : Response.json({ code: "PGRST116", message: `${rows.length} rows` }, { status: 406 });
    } catch (error) {
      const { code, message } = error as { code?: string; message: string };
      return Response.json({ code, message }, { status: 400 });
    }
  };
}

const now = "2026-12-20T20:00:00.000Z";

const visit = (changes: Partial<RestaurantVisitLog> = {}): RestaurantVisitLog => ({
  id: "11111111-1111-4111-8111-111111111111",
  userId: "user-1",
  restaurantId: "node-123",
  restaurantName: "Roots",
  visitDate: "2026-12-20",
  rating: 4.5,
  notes: "Molt bo",
  dishesTried: ["Canelons vegans"],
  createdAt: now,
  updatedAt: now,
  ...changes,
});

const review = (changes: Partial<RestaurantReview> = {}): RestaurantReview => ({
  id: "33333333-3333-4333-8333-333333333333",
  restaurantId: "node-123",
  userId: "user-1",
  userName: "@user",
  leavesScore: 4,
  comment: "",
  createdAt: now,
  updatedAt: now,
  ...changes,
});

describe("Supabase stores on the real schema", () => {
  let db: PGlite;
  let client: SupabaseClient;

  beforeAll(async () => {
    db = await createDatabase();
    client = createClient("http://database.test", "test-key", {
      auth: { persistSession: false, autoRefreshToken: false },
      global: { fetch: databaseFetch },
    });
  }, 60_000);

  beforeEach(() => {
    vi.stubGlobal("fetch", restApi(db));
  });

  beforeEach(async () => {
    await db.exec("truncate restaurant_visits, dish_hearts, restaurant_reviews, user_top4, menus, usage_counters, community_edits, dish_reports");
  });

  afterAll(async () => {
    await db.close();
  });

  it("keeps a visit after the API restarts", async () => {
    await new SupabaseRestaurantVisitStore(client).saveVisit(visit());

    const visits = await new SupabaseRestaurantVisitStore(client).getUserVisits("user-1");
    expect(visits).toMatchObject([{ id: visit().id, rating: 4.5, notes: "Molt bo", dishesTried: ["Canelons vegans"] }]);
  });

  it("keeps a heart on a dish once per person and restaurant, visit or not, until the account goes", async () => {
    const store = new SupabaseRestaurantVisitStore(client);

    await store.setDishHeart("user-1", "node-123", "Canelons vegans", true);
    await store.setDishHeart("user-1", "node-123", "Canelons vegans", true);
    await store.setDishHeart("user-2", "node-123", "Canelons vegans", true);
    expect(await store.getRestaurantDishHearts("node-123")).toEqual({ "Canelons vegans": 2 });
    expect(await store.getUserDishHearts("user-1")).toEqual([{ restaurantId: "node-123", dish: "Canelons vegans" }]);

    await store.setDishHeart("user-2", "node-123", "Canelons vegans", false);
    await store.deleteUserData("user-1");
    expect(await store.getRestaurantDishHearts("node-123")).toEqual({});
  });

  it("keeps a heart written by the previous API when its visit is deleted", async () => {
    const store = new SupabaseRestaurantVisitStore(client);
    await store.saveVisit(visit());
    const inserted = await client.from("dish_hearts").insert({ visit_id: visit().id, user_id: "user-1", restaurant_id: "node-123", dish: "Flam" });
    expect(inserted.error).toBeNull();

    const deleted = await client.from("restaurant_visits").delete().eq("id", visit().id);
    expect(deleted.error).toBeNull();

    expect(await store.getRestaurantDishHearts("node-123")).toEqual({ Flam: 1 });
  });

  it("updates the entry when the same place and day is logged from another device", async () => {
    const store = new SupabaseRestaurantVisitStore(client);
    await store.saveVisit(visit());

    const saved = await store.saveVisit(visit({ id: "22222222-2222-4222-8222-222222222222", rating: 3, notes: "Hi he tornat" }));

    expect(saved).toMatchObject({ id: visit().id, rating: 3, notes: "Hi he tornat" });
    expect(await store.getUserVisits("user-1")).toHaveLength(1);
  });

  it("joins two entries when one is moved to the day of the other", async () => {
    const store = new SupabaseRestaurantVisitStore(client);
    const other = visit({ id: "22222222-2222-4222-8222-222222222222", visitDate: "2026-12-21" });
    await store.saveVisit(visit());
    await store.saveVisit(other);

    await store.saveVisit({ ...other, visitDate: "2026-12-20", notes: "Mogut" });

    expect(await store.getUserVisits("user-1")).toMatchObject([{ id: visit().id, notes: "Mogut" }]);
  });

  it("says so when a visit cannot be saved, instead of keeping it only in memory", async () => {
    const store = new SupabaseRestaurantVisitStore(client);
    await expect(store.saveVisit(visit({ id: "visit_1734900000000_ab12c" }))).rejects.toThrow(/uuid/);
    expect(await store.getUserVisits("user-1")).toEqual([]);
  });

  it("deletes a visit and keeps the Top 4", async () => {
    const store = new SupabaseRestaurantVisitStore(client);
    await store.saveVisit(visit());
    await store.saveUserTop4("user-1", [
      { id: "node-123", name: "Roots", address: "Barcelona", latitude: 41, longitude: 2, mapUrl: "https://openstreetmap.org", provider: "openstreetmap" },
    ]);

    expect(await store.deleteVisit(visit().id, "user-1")).toBe(true);
    expect(await store.getUserVisits("user-1")).toEqual([]);
    expect(await store.getUserTop4("user-1")).toMatchObject([{ id: "node-123" }]);
  });

  it("keeps a review with half a leaf, one per person and place", async () => {
    const store = new SupabaseRestaurantReviewStore(client);
    await store.saveReview(review());
    await store.saveReview(review({ id: "44444444-4444-4444-8444-444444444444", leavesScore: 4.5 }));

    const { reviews, stats } = await new SupabaseRestaurantReviewStore(client).getReviews("node-123");
    expect(reviews).toHaveLength(1);
    expect(reviews[0]!.leavesScore).toBe(4.5);
    expect(stats.averageLeaves).toBe(4.5);
  });

  it.each([0.5, 1, 4.5, 5])("accepts a review of %s leaves, from the request to the table", async (leavesScore) => {
    expect(createReviewRequestSchema.safeParse({ leavesScore }).success).toBe(true);
    const store = new SupabaseRestaurantReviewStore(client);
    await store.saveReview(review({ leavesScore }));
    expect((await store.getReviews("node-123")).reviews[0]!.leavesScore).toBe(leavesScore);
  });

  it.each([0, 5.5])("the table rejects a review of %s leaves", async (leavesScore) => {
    await expect(new SupabaseRestaurantReviewStore(client).saveReview(review({ leavesScore }))).rejects.toThrow();
  });

  describe("community edits", () => {
    const ana = "55555555-5555-4555-8555-555555555555";
    const biel = "66666666-6666-4666-8666-666666666666";
    // A map place, with no row in "venues".
    const place: RestaurantCandidate = {
      id: "node-123", name: "Roots", address: "Carrer Inventat, 1, Barcelona", latitude: 41.4, longitude: 2.1,
      mapUrl: "https://openstreetmap.org", provider: "openstreetmap",
    };
    // New objects each time, as after the API restarts: nothing is left in memory.
    const open = () => new CommunityEdits(new SupabaseCommunityEditStore(client));
    const edit = (userId: string, changes: EditChanges, extra: { dish?: string; note?: string } = {}) =>
      open().add({ place, userId, changes, ...extra });
    const shown = async () => (await open().current()).place(place);

    beforeEach(async () => {
      await db.query("insert into auth.users (id) values ($1), ($2) on conflict do nothing", [ana, biel]);
    });

    it("keeps a correction after the API restarts", async () => {
      expect(await edit(ana, { address: "Carrer Nou, 2, Barcelona" }, { note: "Hi he anat" })).toBe(true);
      expect((await shown()).restaurant).toMatchObject({ name: "Roots", address: "Carrer Nou, 2, Barcelona" });
      expect(await open().store.listByUser(ana)).toMatchObject([{ note: "Hi he anat" }]);
    });

    it("closes a place that is only on the map, also after the API restarts", async () => {
      await edit(ana, { closed: true });
      expect((await shown()).closed).toBe(true);
    });

    it("keeps a dish as someone corrected it", async () => {
      const dish = { verdict: "vegetarian" as const, reason: "It has milk.", modifications: [] };
      await edit(ana, { dish }, { dish: "croquetes" });
      expect(await open().store.list()).toMatchObject([{ dish: "croquetes", changes: { dish } }]);
    });

    it("keeps a correction to a product, which is not about a place, and undoes it", async () => {
      const changes = { verdict: "vegetarian" as const, reason: "It has milk.", reasonCa: "Porta llet." };
      expect(await open().add({ productCode: "4006381333931", userId: ana, changes, note: "Porta llet" })).toBe(true);
      expect((await open().current()).product("4006381333931")).toMatchObject(changes);
      expect(await open().store.listByUser(ana)).toMatchObject([{ productCode: "4006381333931", note: "Porta llet" }]);
      await db.exec("update community_edits set undone_at = now()");
      expect((await open().current()).product("4006381333931")).toBeUndefined();
      await expect(db.exec("insert into community_edits (changes) values ('{}')")).rejects.toThrow(/about_check/);
    });

    it("undoes one change, or all of an account, with the statements of docs/backup.md", async () => {
      const statements = readFileSync(new URL("../../../docs/backup.md", import.meta.url), "utf8")
        .match(/^update public\.community_edits .*;$/gm)!;
      expect(statements).toHaveLength(2);
      await edit(ana, { name: "Dolent" });
      await edit(ana, { address: "Enlloc" });
      await edit(biel, { openingHours: "Mo-Su 13:00-16:00" });
      const { rows } = await db.query<{ id: number }>("select id from community_edits order by id");

      await db.exec(statements[0]!.replace("123", String(rows[0]!.id)));
      expect((await shown()).restaurant).toMatchObject({ name: "Roots", address: "Enlloc" });
      await db.exec(statements[1]!.replace(/'[0-9a-f-]{36}'/, `'${ana}'`));
      expect((await shown()).restaurant).toMatchObject({ address: place.address, openingHours: "Mo-Su 13:00-16:00" });
    });

    it("stops an account at its daily limit, also with requests at the same time", async () => {
      const saved = await Promise.all(Array.from({ length: DAILY_EDIT_LIMIT + 5 }, (_, i) => edit(ana, { name: `Roots ${i}` })));
      expect(saved.filter(Boolean)).toHaveLength(DAILY_EDIT_LIMIT);
      expect(await edit(biel, { name: "Roots" })).toBe(true);
      await db.exec("update community_edits set created_at = now() - interval '25 hours'");
      expect(await edit(ana, { name: "Roots" })).toBe(true);
    });

    it("reads every change, beyond the row limit of a request", async () => {
      await db.exec(`insert into community_edits (place_id, place_name, latitude, longitude, changes)
        select 'node-' || n, 'Local', 41, 2, '{"name": "Un altre"}' from generate_series(1, 2100) n`);
      expect(await open().store.list()).toHaveLength(2100);
    });

    it("keeps the corrections of a deleted account without saying whose they were", async () => {
      await edit(ana, { openingHours: "Mo-Su 13:00-16:00" }, { note: "Soc l'Ana" });
      await open().store.forgetUser(ana);
      await db.query("delete from auth.users where id = $1", [ana]);
      expect((await shown()).restaurant.openingHours).toBe("Mo-Su 13:00-16:00");
      expect((await db.query("select user_id, note from community_edits")).rows).toEqual([{ user_id: null, note: null }]);

      // Even if the API did not get to it, the account can be deleted.
      await edit(biel, { name: "Roots 2" });
      await db.query("delete from auth.users where id = $1", [biel]);
    });

    it("says so when a change cannot be saved", async () => {
      await expect(edit("not-a-uuid", { name: "Roots" })).rejects.toThrow(/uuid/);
    });

    it("only lets the API in", async () => {
      const { rows } = await db.query(`
        select r as role, has_table_privilege(r, 'public.community_edits', 'select') as reads,
          has_function_privilege(r, 'public.add_community_edit(text,text,double precision,double precision,text,text,uuid,jsonb,text,integer)', 'execute') as adds
        from unnest(array['anon', 'authenticated', 'service_role']) r`);
      expect(rows).toEqual([
        { role: "anon", reads: false, adds: false },
        { role: "authenticated", reads: false, adds: false },
        { role: "service_role", reads: true, adds: true },
      ]);
    });
  });

  describe("dish reports", () => {
    const report = { placeId: "node-123", placeName: "Roots", menuId: "menu-1", section: "Tapes", dish: "Croquetes", verdict: "vegan" as const, note: "Porten ou" };

    it("keeps a report until it is marked as handled, with the statements of docs/dish-reports.md", async () => {
      const [pending, handle] = [...readFileSync(new URL("../../../docs/dish-reports.md", import.meta.url), "utf8").matchAll(/```sql\n([\s\S]*?)```/g)].map((match) => match[1]!);
      const store = new SupabaseDishReportStore(client);
      expect(await store.add({ ...report, dish: "Truita", verdict: "vegetarian", placeId: undefined })).toBe(true);
      expect(await store.add(report)).toBe(true);
      expect(await store.add({ ...report, dish: "Bunyols", verdict: "non_vegetarian" })).toBe(true);

      const { rows } = await db.query<Row>(pending!);
      expect(rows.map(({ dish }) => dish)).toEqual(["Croquetes", "Bunyols", "Truita"]);
      expect(rows[0]).toMatchObject({ place_name: "Roots", verdict: "vegan", note: "Porten ou", app_url: "https://vegantools.org/restaurant/node-123/menu" });

      await db.exec(handle!.replace("123", String(rows[0]!.id)));
      expect((await db.query(pending!)).rows).toHaveLength(2);
    });

    it("stops at the daily limit and goes on the next day", async () => {
      await db.exec(`insert into dish_reports (place_name, menu_id, section, dish, verdict)
        select 'Roots', 'm', 's', 'd', 'vegan' from generate_series(1, ${DAILY_REPORT_LIMIT})`);
      const store = new SupabaseDishReportStore(client);
      expect(await store.add(report)).toBe(false);
      await db.exec("update dish_reports set created_at = now() - interval '25 hours'");
      expect(await store.add(report)).toBe(true);
    });

    it("only lets the API in", async () => {
      const { rows } = await db.query(`select r as role, has_table_privilege(r, 'public.dish_reports', 'select') as reads
        from unnest(array['anon', 'authenticated', 'service_role']) r`);
      expect(rows).toEqual([{ role: "anon", reads: false }, { role: "authenticated", reads: false }, { role: "service_role", reads: true }]);
    });
  });

  it("creates, updates and publishes a menu", async () => {
    const repository = new SupabaseRepository(client);
    const menu = await repository.createMenu();
    await repository.setMenu({ ...menu, status: "ready" });
    await repository.updateMenu(menu.id, menu.editToken, { restaurantName: "Roots" });

    const published = await repository.publishMenu(menu.id, menu.editToken);
    expect(await repository.getPublicMenu(published!.publicSlug!)).toMatchObject({ restaurantName: "Roots" });
  });

  describe("the public key, which anyone can take from the web app", () => {
    const KEEP_ALIVE_TABLES = ["products", "restaurant_menu_cache", "restaurant_reviews", "venues"];

    it("only reads the tables of the keep-alive workflow, also with an account", async () => {
      const { rows } = await db.query<{ access: string }>(`
        select concat_ws(' ', r.role, lower(p.privilege), c.relname) as access
        from pg_class c, unnest(array['anon', 'authenticated']) r(role),
          unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE', 'TRUNCATE', 'REFERENCES', 'TRIGGER']) p(privilege)
        where c.relnamespace = 'public'::regnamespace and c.relkind in ('r', 'p', 'v', 'm', 'f')
          and case when p.privilege in ('DELETE', 'TRUNCATE', 'TRIGGER')
            then has_table_privilege(r.role, c.oid, p.privilege)
            else has_any_column_privilege(r.role, c.oid, p.privilege) end
        order by 1`);
      expect(rows.map(({ access }) => access)).toEqual(KEEP_ALIVE_TABLES.map((table) => `anon select ${table}`));
    });

    it("leaves the API's secret key with all its access", async () => {
      const { rows } = await db.query(`
        select c.relname, p.privilege from pg_class c, unnest(array['SELECT', 'INSERT', 'UPDATE', 'DELETE']) p(privilege)
        where c.relnamespace = 'public'::regnamespace and c.relkind = 'r' and c.relname <> 'spatial_ref_sys'
          and not has_table_privilege('service_role', c.oid, p.privilege)`);
      expect(rows).toEqual([]);
    });

    it("has no row policy left for anything else", async () => {
      const { rows } = await db.query<{ policy: string }>(`
        select concat_ws(' ', lower(cmd), tablename) as policy from pg_policies
        where schemaname = 'public' order by 1`);
      expect(rows.map(({ policy }) => policy)).toEqual(KEEP_ALIVE_TABLES.map((table) => `select ${table}`));
    });

    it("cannot call any database function", async () => {
      const { rows } = await db.query(`
        select r.role, p.proname from pg_proc p, unnest(array['anon', 'authenticated']) r(role)
        where p.pronamespace = 'public'::regnamespace and has_function_privilege(r.role, p.oid, 'EXECUTE')`);
      expect(rows).toEqual([]);
    });

    it("is turned away when it tries, while the keep-alive still reads", async () => {
      const attempt = async (role: string, sql: string) => {
        await db.exec(`set role ${role}`);
        try {
          await db.exec(sql);
          return "allowed";
        } catch (error) {
          return (error as Error).message;
        } finally {
          await db.exec("reset role");
        }
      };
      for (const table of KEEP_ALIVE_TABLES) {
        expect(await attempt("anon", `select * from public.${table} limit 1`), table).toBe("allowed");
      }
      const review = "insert into restaurant_reviews (restaurant_id, user_id, user_name, leaves_score) values ('r', 'u', 'x', 5)";
      expect(await attempt("authenticated", review)).toMatch(/permission denied/);
      expect(await attempt("authenticated", "update menus set status = 'published'")).toMatch(/permission denied/);
      expect(await attempt("anon", "select edit_token_hash from menus")).toMatch(/permission denied/);
      await db.exec("create table public.created_later (id int)");
      expect(await attempt("authenticated", "select * from public.created_later")).toMatch(/permission denied/);
      await db.exec("drop table public.created_later");
    });
  });

  it("adds up the usage counters", async () => {
    const counters = new UsageCounters(client);
    counters.increment("menus.cache.hit", 2);
    await counters.flush();
    counters.increment("menus.cache.hit");
    await counters.flush();

    const { rows } = await db.query<{ count: number }>("select count from usage_counters where metric = 'menus.cache.hit'");
    expect(Number(rows[0]!.count)).toBe(3);
  });

  describe("the check that writes are being saved", () => {
    let counters: UsageCounters;

    beforeEach(() => {
      counters = new UsageCounters(client);
      onRejectedWrite((table) => counters.countRejectedWrite(table));
    });

    it("passes when everything is saved, also the same visit from two devices", async () => {
      const store = new SupabaseRestaurantVisitStore(client);
      await store.saveVisit(visit());
      await store.saveVisit(visit({ id: "22222222-2222-4222-8222-222222222222" }));
      expect(await counters.checkWrites()).toEqual({ ok: true });
    });

    it("fails after the database rejects a visit, today and tomorrow", async () => {
      // The ids the app used to send: every visit was rejected for months and nobody knew.
      const store = new SupabaseRestaurantVisitStore(client);
      await expect(store.saveVisit(visit({ id: "log_1766260800000_abc" }))).rejects.toThrow();

      const failure = { ok: false, rejected: [{ table: "restaurant_visits", count: 1 }] };
      expect(await counters.checkWrites()).toMatchObject(failure);
      await db.exec("update usage_counters set day = day - 1");
      expect(await counters.checkWrites()).toMatchObject(failure);
      await db.exec("update usage_counters set day = day - 1");
      expect(await counters.checkWrites()).toEqual({ ok: true });
    });

    it("fails when it cannot write the counters, and passes once it can", async () => {
      // How production is until 202612230101_backup_restore.sql is run.
      await db.exec(`
        revoke all on usage_counters from service_role;
        revoke all on function increment_usage_counter(date, text, bigint) from service_role;
        set role service_role;
      `);
      const health = await counters.checkWrites();
      await db.exec(`
        reset role;
        grant all on usage_counters to service_role;
        grant execute on function increment_usage_counter(date, text, bigint) to service_role;
      `);
      expect(health).toEqual({ ok: false, problem: "The usage counters cannot be written." });
      expect(await counters.checkWrites()).toEqual({ ok: true });
    });
  });
});
