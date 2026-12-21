import { tmpdir } from "node:os";
import { join } from "node:path";
import { defineConfig, devices } from "@playwright/test";
import { API_ORIGIN, WEB_ORIGIN, mode } from "./support/sandbox.ts";

/**
 * Exploratory scenarios: slow, visible, with a person judging. NOT part of CI and NOT in
 * `npm run check`; run on demand with `npm run explore` (see docs/exploratory.md).
 *
 * The web app is the production build (`npm run build` first). The API is started here with
 * in-memory stores (no Supabase) and is never reused from an existing process, so a scenario
 * can never write to the real database.
 */
const apiPort = new URL(API_ORIGIN).port;

export default defineConfig({
  testDir: ".",
  testMatch: "**/*.scenario.ts",
  timeout: 60 * 60_000, // a person is in the loop
  workers: 1,
  fullyParallel: false,
  retries: 0,
  reporter: "list",
  outputDir: join(tmpdir(), "vegan-tools-exploratory-output"),
  use: {
    baseURL: WEB_ORIGIN,
    locale: "ca-ES",
    headless: mode.unattended,
    launchOptions: { slowMo: mode.unattended ? 0 : Number(process.env.EXPLORE_SLOWMO ?? 200) },
  },
  projects: [
    {
      name: "desktop",
      // With a person present the page takes the real window (maximised): a fixed 820 px viewport
      // can be taller than the screen and hides the bar at the bottom, where the questions are.
      use: mode.unattended
        ? { ...devices["Desktop Chrome"], viewport: { width: 1366, height: 820 } }
        : { ...devices["Desktop Chrome"], viewport: null, deviceScaleFactor: undefined, launchOptions: { slowMo: Number(process.env.EXPLORE_SLOWMO ?? 200), args: ["--start-maximized"] } },
    },
    { name: "mobile", use: { ...devices["Pixel 7"] } },
  ],
  webServer: [
    {
      command: "npm run preview -w @vegan-tools/web -- --port 4173 --strictPort",
      cwd: "..",
      url: WEB_ORIGIN,
      reuseExistingServer: true,
      timeout: 60_000,
    },
    {
      command: "npx tsx apps/api/src/server.ts",
      cwd: "..",
      url: `${API_ORIGIN}/health`,
      reuseExistingServer: false,
      timeout: 60_000,
      env: {
        PORT: apiPort,
        WEB_ORIGIN,
        // Empty on purpose: both unset means in-memory stores, whatever .env says.
        SUPABASE_URL: "",
        SUPABASE_SECRET_KEY: "",
        MENU_SOURCE_DIR: join(tmpdir(), "vegan-tools-exploratory-menu-sources"),
        // Fixture runs spend no quota; live runs use the key from .env.
        ...(mode.live ? {} : { GEMINI_API_KEY: "" }),
      },
    },
  ],
});
