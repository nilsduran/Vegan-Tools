/**
 * @file lazyPage.ts
 * @description Loads a page's file the first time someone opens it, and tells what to do when
 * it does not arrive. If a new version has been published since the tab was opened, the old
 * files are gone and only a reload helps, so it is done at once. Otherwise the failure
 * reaches PageErrorBoundary, which tells the person.
 */

import { lazy, type ComponentType } from "react";

/** The page's file did not arrive (no connection, or missing on the server). */
export class PageFileError extends Error {}

const RELOADED_FOR_KEY = "vegan-tools-reloaded-for";
const VERSION_CHECK_MS = 5_000;

/** The file that starts the app. Its name changes with every version. */
const ENTRY_FILE = /<script[^>]*\btype="module"[^>]*\bsrc="([^"]+)"/;

/** Reloads if the server has another version. Once per version: a second try would not help. */
async function reloadIfNewVersion(): Promise<boolean> {
  const { pathname } = window.location;
  try {
    // With a query, so that the service worker does not answer with its own copy.
    const response = await fetch(`/index.html?now=${Date.now()}`, {
      cache: "no-store",
      signal: AbortSignal.timeout(VERSION_CHECK_MS),
    });
    const published = ENTRY_FILE.exec(await response.text())?.[1];
    const running = document.querySelector('script[type="module"][src]')?.getAttribute("src");
    if (!published || published === running || sessionStorage.getItem(RELOADED_FOR_KEY) === published) return false;
    // Already on another page, maybe writing something there.
    if (window.location.pathname !== pathname) return false;
    sessionStorage.setItem(RELOADED_FOR_KEY, published);
  } catch {
    // No connection, or no storage to note the reload in: it could repeat forever.
    return false;
  }
  window.location.reload();
  return true;
}

export function lazyPage(load: () => Promise<ComponentType>) {
  return lazy(async () => {
    try {
      return { default: await load() };
    } catch (cause) {
      // Reloading: keep the loading indicator until the browser leaves.
      if (await reloadIfNewVersion()) return new Promise<never>(() => {});
      throw new PageFileError("The page's file did not load.", { cause });
    }
  });
}
