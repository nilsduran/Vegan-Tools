/**
 * @file database-fetch.ts
 * @description The fetch that every write to Supabase goes through, to notice the ones the database rejects.
 * It works below the stores on purpose: a store that ignores the error, as the visits did for months, is
 * noticed too. Only the name of the table is reported, never what was being written.
 */

/** The row is already there. Two devices with the same visit cause it, and the store then joins them. */
const UNIQUE_VIOLATION = "23505";

/** If the counters cannot be written, /health/writes notices it by itself. */
const COUNTERS_FUNCTION = "rpc/increment_usage_counter";

let report: (table: string) => void = () => {};

export function onRejectedWrite(listener: (table: string) => void): void {
  report = listener;
}

export const databaseFetch: typeof fetch = async (input, init) => {
  const response = await fetch(input, init);
  const method = init?.method ?? "GET";
  if (response.ok || method === "GET" || method === "HEAD") return response;

  const { pathname } = new URL(input instanceof Request ? input.url : input);
  const table = pathname.split("/rest/v1/")[1];
  if (!table || table === COUNTERS_FUNCTION) return response;

  const { code } = (await response.clone().json().catch(() => ({}))) as { code?: string };
  if (code !== UNIQUE_VIOLATION) {
    console.warn(`The database rejected a write to ${table} (${response.status}, ${code ?? "no code"}).`);
    report(table);
  }
  return response;
};
