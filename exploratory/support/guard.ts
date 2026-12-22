/**
 * @file guard.ts
 * @description The sandbox rule of the exploratory scenarios: nothing they do may be written outside
 * the sandbox. The browser may read the world (map tiles, fonts, images), but every API call is
 * sent to the sandbox API (in-memory stores), whatever address the build has baked in, and any other
 * write is blocked and reported.
 */

import type { BrowserContext } from "@playwright/test";

export interface Sandbox {
  /** Origin of the web app under test, e.g. http://localhost:4173 */
  web: string;
  /** Origin of the sandbox API, e.g. http://localhost:3099 */
  api: string;
}

export type Decision =
  | { action: "allow" }
  | { action: "proxy"; url: string }
  | { action: "block"; reason: string };

const READ_ONLY = new Set(["GET", "HEAD", "OPTIONS"]);

export function decide(request: { url: string; method: string }, sandbox: Sandbox): Decision {
  let url: URL;
  try {
    url = new URL(request.url);
  } catch {
    return { action: "allow" };
  }
  if (!/^https?:$/.test(url.protocol)) return { action: "allow" };
  if (url.origin === sandbox.web || url.origin === sandbox.api) return { action: "allow" };
  // The production build may point at the real API (VITE_API_URL): redirect it to the sandbox.
  if (url.pathname.startsWith("/v1/")) return { action: "proxy", url: `${sandbox.api}${url.pathname}${url.search}` };
  if (READ_ONLY.has(request.method.toUpperCase())) return { action: "allow" };
  return { action: "block", reason: `${request.method.toUpperCase()} ${url.host}${url.pathname}` };
}

/** Installs the rule on a browser context. `onBlocked` receives each blocked write. */
export async function installGuard(context: BrowserContext, sandbox: Sandbox, onBlocked: (reason: string) => void) {
  await context.route("**/*", async (route) => {
    const request = route.request();
    const decision = decide({ url: request.url(), method: request.method() }, sandbox);
    if (decision.action === "allow") return route.continue();
    if (decision.action === "proxy") {
      try {
        return await route.fulfill({ response: await route.fetch({ url: decision.url }) });
      } catch {
        return route.abort("connectionrefused");
      }
    }
    onBlocked(decision.reason);
    return route.abort("blockedbyclient");
  });
}
