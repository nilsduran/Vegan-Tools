/** Where the sandbox lives. Shared by the Playwright config and the runner. */
export const WEB_ORIGIN = "http://localhost:4173";
export const API_ORIGIN = "http://localhost:3099";

/** How long each step stays on screen before the next one, by --pace. */
export const PACE_MS = { slow: 6000, normal: 3000, fast: 800 } as const;

export const mode = {
  live: process.env.EXPLORE_LIVE === "1",
  unattended: process.env.EXPLORE_UNATTENDED === "1",
  stepMode: process.env.EXPLORE_STEP === "1",
  paceMs: PACE_MS[(process.env.EXPLORE_PACE as keyof typeof PACE_MS) ?? "normal"] ?? PACE_MS.normal,
};
