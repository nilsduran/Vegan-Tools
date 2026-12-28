/**
 * @file afterSignIn.ts
 * @description Signing in with Google takes the person out of the page. This remembers what they were about
 * to do in a place, to go on with it when they come back.
 */

export type PlaceAction = "visit" | "liked" | "wantToGo";

interface AfterSignIn {
  placeId: string;
  action: PlaceAction;
}

const KEY = "vegan_tools_after_sign_in";
/** Later than this, a dialog that opens by itself would be a surprise. */
const MAX_AGE_MS = 15 * 60_000;

/** Ids of the same place may come with or without the prefix of the catalogue. */
const bareId = (id: string) => id.replace(/^featured-/, "");

/** To call when leaving for Google. Without anything to do, it forgets what an abandoned attempt left. */
export function rememberAfterSignIn(pending?: AfterSignIn): void {
  try {
    if (pending) sessionStorage.setItem(KEY, JSON.stringify({ ...pending, leftAt: Date.now() }));
    else sessionStorage.removeItem(KEY);
  } catch {
    // Without storage the person signs in all the same, and has to press again.
  }
}

function readOnReturn(): (AfterSignIn & { leftAt: number }) | undefined {
  try {
    const stored = sessionStorage.getItem(KEY);
    sessionStorage.removeItem(KEY);
    // Without a session in the address, the person came back without signing in.
    if (!stored || !window.location.hash.includes("access_token=")) return undefined;
    return JSON.parse(stored) as AfterSignIn & { leftAt: number };
  } catch {
    return undefined;
  }
}

// Read now: Supabase takes the session out of the address when it starts. That is why auth.tsx loads this file.
let returned = typeof window === "undefined" ? undefined : readOnReturn();

/** What the person was about to do in this place before signing in. It is told only once. */
export function takeAfterSignIn(placeId: string): PlaceAction | undefined {
  const pending = returned;
  returned = undefined;
  if (!pending || bareId(pending.placeId) !== bareId(placeId) || Date.now() - pending.leftAt > MAX_AGE_MS) return undefined;
  return pending.action;
}
