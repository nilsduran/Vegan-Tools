/**
 * @file supabase-project.mjs
 * @description A Supabase project as copy.mjs sees it, through the same HTTPS API and secret key as apps/api.
 * Supabase returns at most 1,000 rows per request without saying so: everything here is read in pages and counted.
 */

import { createClient } from "@supabase/supabase-js";
import { inBatches, rowId } from "./copy.mjs";

const PAGE = 200;

export function supabaseProject(url, secretKey) {
  const client = createClient(url, secretKey, { auth: { persistSession: false, autoRefreshToken: false } });
  const check = ({ data, error, count }) => {
    if (error) throw Object.assign(new Error([error.message, error.hint].filter(Boolean).join(". ")), { code: error.code });
    return { data, count };
  };

  async function listFolder(bucket, folder) {
    const entries = [];
    for (;;) {
      const { data } = check(await client.storage.from(bucket).list(folder, { limit: PAGE, offset: entries.length }));
      if (!data.length) break;
      entries.push(...data);
    }
    const path = (entry) => (folder ? `${folder}/${entry.name}` : entry.name);
    // Entries without an id are folders.
    const nested = await inBatches(entries.filter((entry) => !entry.id), 8, (entry) => listFolder(bucket, path(entry)));
    return [
      ...entries.filter((entry) => entry.id).map((entry) => ({ bucket, path: path(entry), size: entry.metadata.size, mimeType: entry.metadata.mimetype })),
      ...nested.flat(),
    ];
  }

  return {
    name: new URL(url).hostname.split(".")[0],

    /**
     * The tables the API can use with this key; the browser key cannot read this list. A table without a grant to
     * service_role is not here, but then the app cannot have written anything in it.
     */
    async tableNames() {
      const response = await fetch(new URL("/rest/v1/", url), { headers: { apikey: secretKey, Authorization: `Bearer ${secretKey}` } });
      if (!response.ok) throw new Error(`no s'ha pogut llegir (${response.status}). La clau ha de ser la secreta (sb_secret_…), no la pública`);
      return Object.keys((await response.json()).definitions);
    },

    async rows(table) {
      const rows = [];
      let expected;
      do {
        // Each page starts with the last row of the one before: if it is another row, something moved in between.
        const start = Math.max(rows.length - 1, 0);
        let query = client.from(table.name).select("*", { count: "exact" }).range(start, start + PAGE - 1);
        for (const column of table.key) query = query.order(column);
        const { data, count } = check(await query);
        if (count === null) throw new Error("Supabase no ha dit quantes files té");
        const moved = rows.length && data.length && rowId(table, data[0]) !== rowId(table, rows.at(-1));
        if (moved || (expected !== undefined && count !== expected)) throw new Error("ha canviat mentre es llegia. Torna-ho a provar");
        expected = count;
        const next = rows.length ? data.slice(1) : data;
        rows.push(...next);
        if (!next.length && rows.length < expected) throw new Error(`només han arribat ${rows.length} files de ${expected}`);
      } while (rows.length < expected);
      const distinct = new Set(rows.map((row) => rowId(table, row))).size;
      if (distinct !== expected) throw new Error(`han arribat ${distinct} files diferents de ${expected}. Torna-ho a provar`);
      return rows;
    },

    async restoreRows(table, rows) {
      check(await client.rpc("restore_backup_rows", { p_table: table.name, p_rows: rows }));
    },

    /** Passwords cannot be exported: only what is needed to create the same account again. */
    async accounts() {
      const accounts = [];
      let total = 0;
      for (let page = 1; ; page += 1) {
        const { data } = check(await client.auth.admin.listUsers({ page, perPage: PAGE }));
        if (!data.users.length) break;
        total = data.total || total;
        accounts.push(...data.users.map(({ id, email, phone, email_confirmed_at, created_at, user_metadata, app_metadata }) =>
          ({ id, email, phone, email_confirmed_at, created_at, user_metadata, app_metadata })));
      }
      if (new Set(accounts.map((account) => account.id)).size !== Math.max(total, accounts.length)) {
        throw new Error(`han arribat ${accounts.length} comptes de ${total}. Torna-ho a provar`);
      }
      return accounts;
    },

    async createAccount({ id, email, phone, email_confirmed_at, user_metadata, app_metadata }) {
      // Supabase fills in the sign-in method itself.
      const { provider: _provider, providers: _providers, ...metadata } = app_metadata ?? {};
      const { data } = check(await client.auth.admin.createUser({
        id,
        email: email || undefined,
        phone: phone || undefined,
        email_confirm: Boolean(email_confirmed_at),
        user_metadata: user_metadata ?? {},
        app_metadata: metadata,
      }));
      if (data.user.id !== id) throw new Error(`El compte ${id} s'ha creat amb un altre identificador (${data.user.id})`);
    },

    async files() {
      const { data: buckets } = check(await client.storage.listBuckets());
      if (!buckets.some((bucket) => bucket.id === "menu-sources")) throw new Error("no hi ha el magatzem menu-sources");
      const files = [];
      for (const bucket of buckets) files.push(...(await listFolder(bucket.id, "")));
      return files;
    },

    async download({ bucket, path }) {
      const { data } = check(await client.storage.from(bucket).download(path));
      return Buffer.from(await data.arrayBuffer());
    },

    async upload({ bucket, path, mimeType }, content) {
      check(await client.storage.from(bucket).upload(path, content, { contentType: mimeType, upsert: true }));
    },
  };
}
