/**
 * @file read-menus.ts
 * @description Reads a batch of menus with Claude, using the plan signed in on this computer
 * (`claude auth login`), and leaves them in eval/results/menu-batch to be reviewed.
 *
 *   npm run read:menus -- --new 5            # reads 5 menus that nobody has read yet; publishes nothing
 *   npm run read:menus -- --save             # publishes the ones left in the folder, for everyone
 *
 * It stops at 80 % of the plan's five-hour limit (--until=0.8). Run it again later: what is read stays.
 *
 * It is the API itself, running here with the reader changed, so each menu goes through the same
 * steps as when a visitor asks for it. Websites that OpenStreetMap does not have are looked for with
 * Gemini and Google Search. The other flags are those of preanalyze-menus.ts, which chooses the places.
 * Only by hand and on this computer: a plan cannot be used to answer other people.
 */

import { execSync, spawn } from "node:child_process";
import { mkdirSync, renameSync, writeFileSync } from "node:fs";
import { basename, join, resolve } from "node:path";
import { config } from "dotenv";
import type { MenuDraft } from "@vegan-tools/domain";
import { answerWithClaude } from "./support/claude-code.js";
import { BatchMenuCache, readBatch, reviewPage } from "./support/menu-batch.js";
import { applySecondLook, secondLookRequest, type LookedDish } from "./support/second-look.js";

const root = resolve(import.meta.dirname, "..");
config({ path: resolve(root, ".env"), quiet: true });
// In a git worktree, the keys live in the main checkout.
config({ path: resolve(execSync("git rev-parse --path-format=absolute --git-common-dir", { cwd: root }).toString().trim(), "..", ".env"), quiet: true });

const args = process.argv.slice(2);
const option = (name: string) => args.find((arg) => arg.startsWith(`--${name}=`))?.slice(name.length + 3);
const MODEL = option("model") ?? "claude-sonnet-5-6";
const UNTIL = Number(option("until") ?? 0.8);
const PUBLIC_API = "https://vegan-tools-api.onrender.com";
const folder = resolve(root, "eval/results/menu-batch");
const page = join(folder, "revisio.md");

if (args.includes("--save")) {
  const { SupabaseRestaurantMenuCache } = await import("../apps/api/src/restaurant-menu-cache.js");
  const { supabaseCredentialsFromEnvironment } = await import("../apps/api/src/environment.js");
  const credentials = supabaseCredentialsFromEnvironment();
  if (!credentials) throw new Error("Falten SUPABASE_URL i SUPABASE_SECRET_KEY al fitxer .env.");
  const cache = new SupabaseRestaurantMenuCache(credentials.url, credentials.secretKey);
  mkdirSync(join(folder, "publicades"), { recursive: true });
  for (const { file, restaurant, menu } of readBatch(folder)) {
    await cache.save(restaurant, menu);
    renameSync(file, join(folder, "publicades", basename(file)));
    console.log(`Publicada: ${restaurant.name}`);
  }
  process.exit(0);
}

// Nothing of what happens from here on reaches the database.
Object.assign(process.env, { SUPABASE_URL: "", SUPABASE_SECRET_KEY: "", GEMINI_DAILY_BUDGET_USD: "" });
process.env.GEMINI_API_KEY ||= "unused";

const spent = { calls: 0, failed: 0, costUsd: 0, planAtStart: 0, planUsed: 0 };
let stop = () => {};
const realFetch = globalThis.fetch;
async function ask(request: Parameters<typeof answerWithClaude>[1]) {
  const { response, costUsd, planUsed } = await answerWithClaude(MODEL, request, option("effort"));
  spent.calls += 1;
  spent.costUsd += costUsd;
  if (planUsed !== undefined) {
    spent.planAtStart ||= planUsed;
    spent.planUsed = planUsed;
    if (planUsed >= UNTIL) stop();
  }
  if (!response.ok) {
    spent.failed += 1;
    console.log(`  Claude: ${(await response.clone().text()).slice(0, 200)}`);
  }
  return response;
}

async function askClaude(request: Parameters<typeof answerWithClaude>[1]): Promise<LookedDish[] | undefined> {
  const response = await ask(request);
  if (!response.ok) return undefined;
  const answer = (await response.json()) as { candidates: Array<{ content: { parts: Array<{ text: string }> } }> };
  return (JSON.parse(answer.candidates[0]!.content.parts[0]!.text) as { dishes: LookedDish[] }).dishes;
}

globalThis.fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  const isSearch = /"googleSearch"/.test(String(init?.body));
  if (!address.includes(":generateContent") || isSearch) return realFetch(input, init);
  return ask(JSON.parse(String(init?.body)));
};

const { buildApp } = await import("../apps/api/src/app.js");
const { GeminiMenuAnalyzer } = await import("../apps/api/src/menu-analyzer.js");
const reader = new GeminiMenuAnalyzer();
const app = await buildApp({
  disableRateLimit: true,
  restaurantMenuCache: new BatchMenuCache(folder, async (id) => {
    const answer = await realFetch(`${PUBLIC_API}/v1/restaurants/${encodeURIComponent(id)}/menu`, { signal: AbortSignal.timeout(60_000) });
    if (answer.ok) return (await answer.json()) as MenuDraft;
    if (answer.status === 404) return undefined;
    throw new Error(`The public API answered ${answer.status}`);
  }),
  menuAnalyzer: {
    async analyze(menu, uploads, options) {
      const failedBefore = spent.failed;
      // Without progress, because Claude Code gives the answer whole.
      const read = await reader.analyze(menu, uploads, { ...options, sectionNotes: true, onProgress: undefined });
      // The app goes on when the second look at the vegan dishes fails. Nobody is waiting here: better to leave the menu out.
      if (spent.failed > failedBefore) throw new Error("A question to Claude failed.");
      return read;
    },
  },
});
app.log.level = "silent";
const address = await app.listen({ port: 0, host: "127.0.0.1" });

const chooser = spawn(process.execPath, ["--import", "tsx", "scripts/preanalyze-menus.ts", "--run", ...args], {
  cwd: root,
  stdio: "inherit",
  env: { ...process.env, API_URL: address },
});
stop = () => {
  console.log(`  Aturat al ${Math.round(spent.planUsed * 100)} % del límit de 5 hores del pla.`);
  stop = () => {};
  chooser.kill();
};
await new Promise((done) => chooser.on("close", done));
await app.close();

// After the reading, because the API gives up a menu that takes more than three minutes.
const waiting = readBatch(folder).filter(({ looked }) => !looked);
async function look() {
  for (let next = waiting.shift(); next; next = waiting.shift()) {
    const { file, restaurant, menu } = next;
    const question = secondLookRequest(menu.sections);
    const looked = question ? await askClaude(question) : [];
    if (looked) writeFileSync(file, JSON.stringify({ restaurant, menu: { ...menu, sections: applySecondLook(menu.sections, looked) }, looked: true }, null, 1));
  }
}
await Promise.all([look(), look(), look(), look()]);

const menus = readBatch(folder);
writeFileSync(page, reviewPage(menus));
console.log(`\n${MODEL}: ${spent.calls} preguntes, ${spent.failed} fallides, equivalent a ${spent.costUsd.toFixed(2)} $ d'API (inclòs al pla).`);
console.log(`Límit de 5 hores del pla: del ${Math.round(spent.planAtStart * 100)} % al ${Math.round(spent.planUsed * 100)} %.`);
console.log(`Per revisar: ${page}\nQuan estigui bé, publica-les amb: npm run read:menus -- --save`);
process.exit(0);
