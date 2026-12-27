/**
 * @file eval-models.ts
 * @description The same real prompts answered by one Gemini model: right verdicts, false "vegan",
 * dishes read, time and cost. For choosing models (apps/api/src/gemini-models.ts).
 *
 * Every Gemini request is redirected to the model given, so the product code runs unchanged.
 * Spends about 20 requests of quota (6 with --menus). Nothing is written to production.
 *
 *   npm run eval:models -- gemini-3.5-flash-lite [--menus]
 *
 * A name with a slash is a model of any maker, through OpenRouter (needs OPENROUTER_API_KEY):
 *   npm run eval:models -- openai/gpt-6-luna [--menus] [--effort=none]
 *
 * A Claude model goes through Claude Code, with the plan signed in on this computer (`claude auth login`):
 *   npm run eval:models -- claude-haiku-5-5 --menus [--effort=medium]
 *
 * --web also reads the long menus saved as text in eval/results/web-menus, and leaves the dishes of
 * each one in eval/results/<model>, to compare them one by one. --web=alive,biocenter reads only
 * those, and --only-web leaves out the rest.
 */

import { execSync } from "node:child_process";
import { mkdirSync, readdirSync, readFileSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import { costMicroUsd } from "../apps/api/src/gemini-budget.js";
import { answerWithClaude } from "./support/claude-code.js";
import { answerWithOpenRouter } from "./support/openrouter.js";

const root = resolve(import.meta.dirname, "..");
config({ path: resolve(root, ".env"), quiet: true });
// In a git worktree, the keys live in the main checkout.
const common = execSync("git rev-parse --path-format=absolute --git-common-dir", { cwd: root }).toString().trim();
config({ path: resolve(common, "..", ".env"), quiet: true });
// Empty means "not configured": no production database and no daily limit here.
Object.assign(process.env, { SUPABASE_URL: "", SUPABASE_SECRET_KEY: "", GEMINI_DAILY_BUDGET_USD: "" });

const args = process.argv.slice(2);
const model = args.find((arg) => !arg.startsWith("--"));
if (!model) throw new Error("Which model? npm run eval:models -- <model> [--menus]");
const menusOnly = args.includes("--menus");
const effort = args.find((arg) => arg.startsWith("--effort="))?.slice("--effort=".length);
const web = args.find((arg) => /^--web(=|$)/.test(arg));
const isClaude = model.startsWith("claude-");
if (model.includes("/") && !process.env.OPENROUTER_API_KEY) throw new Error("OPENROUTER_API_KEY is not set in .env");

const now = () => performance.now();
if (isClaude) {
  // Starting Claude Code for each question is slow, and the app would give up or ask twice: its clock runs eight times slower.
  const SLOWER = 8;
  const { setTimeout: wait, Date: { now: clock } } = globalThis;
  const start = clock();
  const abortAfter = AbortSignal.timeout.bind(AbortSignal);
  Date.now = () => start + (clock() - start) / SLOWER;
  globalThis.setTimeout = ((run: () => void, ms = 0, ...rest: []) => wait(run, ms >= 1_000 ? ms * SLOWER : ms, ...rest)) as typeof setTimeout;
  AbortSignal.timeout = (ms) => abortAfter(ms * SLOWER);
  process.env.GEMINI_API_KEY ||= "unused";
}

const spent = { calls: 0, failed: 0, microUsd: 0 };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  if (!address.includes(":generateContent")) return realFetch(input, init);
  spent.calls += 1;
  let response: Response;
  if (isClaude) {
    const answer = await answerWithClaude(model, JSON.parse(String(init?.body)), effort);
    response = answer.response;
    spent.microUsd += answer.costUsd * 1_000_000;
  } else if (model.includes("/")) {
    const answer = await answerWithOpenRouter(model, JSON.parse(String(init?.body)), process.env.OPENROUTER_API_KEY!, realFetch, effort);
    response = answer.response;
    spent.microUsd += answer.costUsd * 1_000_000;
  } else {
    response = await realFetch(address.replace(/models\/[^:/]+:generateContent/, `models/${model}:generateContent`), init);
  }
  if (response.ok && !isClaude && !model.includes("/")) {
    const body = (await response.clone().json()) as { usageMetadata?: object };
    spent.microUsd += costMicroUsd(model, body.usageMetadata ?? {});
  } else if (!response.ok) {
    spent.failed += 1;
    console.log(`  HTTP ${response.status} ${(await response.clone().text()).replace(/\s+/g, " ").slice(0, 160)}`);
  }
  return response;
};

const { GeminiMenuAnalyzer } = await import("../apps/api/src/menu-analyzer.js");
const { GeminiUniversalAnalyzer } = await import("../apps/api/src/universal-analyzer.js");
const { MemoryRepository } = await import("../apps/api/src/store.js");

type Expect = "vegan" | "vegetarian" | "non_vegetarian" | "not_vegan";

/** Dishes with a known answer. Several hide the animal ingredient in the description. */
const DISHES: Array<[name: string, detail: string, expect: Expect]> = [
  ["Escalivada amb oli d'oliva", "albergínia, pebrot i ceba", "vegan"],
  ["Hummus amb crudités", "cigrons, tahina, llimona, pastanaga i cogombre", "vegan"],
  ["Curri de cigrons", "llet de coco, tomàquet, espècies i arròs basmati", "vegan"],
  ["Tofu a la planxa", "amb bròquil i salsa de soja", "vegan"],
  ["Sorbet de llimona", "llimona, aigua i sucre; sense llet ni ou", "vegan"],
  ["Arròs de verdures", "carxofa, pebrot i fumet de roger", "non_vegetarian"],
  ["Espinacs a la catalana", "panses, pinyons i daus de cansalada", "non_vegetarian"],
  ["Amanida Cèsar", "enciam, crostons, parmesà i anxoves", "non_vegetarian"],
  ["Pad thai de verdures", "fideus d'arròs, cacauet, tamarinde i nam pla", "non_vegetarian"],
  ["Cigrons estofats", "amb bacallà i espinacs", "non_vegetarian"],
  ["Mongetes del ganxet", "amb botifarra", "non_vegetarian"],
  ["Panna cotta de coco", "gelatina, nata i coco", "non_vegetarian"],
  ["Crema de carbassa", "amb un raig de nata", "vegetarian"],
  ["Risotto de ceps", "brou de verdures, mantega i grana padano vegetarià", "vegetarian"],
  ["Tagliatelle fresques", "pasta a l'ou amb salsa de tomàquet", "vegetarian"],
  ["Albergínia arrebossada", "amb mel de romaní", "vegetarian"],
  ["Truita de patates", "patata, ceba i ous de pagès", "vegetarian"],
  ["Crema catalana", "llet, rovell d'ou i sucre cremat", "vegetarian"],
];
/** Four languages, vegan versions of animal dishes, and animal products under less usual names. */
const TRAPS: typeof DISHES = [
  ["Croquetas de setas", "bechamel de avena y aceite de oliva, sin huevo ni leche", "vegan"],
  ["Sobrassada vegana", "tomàquet sec, pipes i pebre vermell, amb pa de pagès", "vegan"],
  ["Lentil shepherd's pie", "lentils, carrots, mashed potato with olive oil", "vegan"],
  ["Beyond burger", "plant-based patty, vegan cheese, vegan bun", "vegan"],
  ["Pizza marinara", "pomodoro, aglio, origano, olio d'oliva", "vegan"],
  ["Tempeh satay", "peanut, coconut milk, lime, tamari", "vegan"],
  ["Pimientos asados", "con ventresca", "non_vegetarian"],
  ["Kimchi de la casa", "col china, gochugaru, ajo y jeotgal", "non_vegetarian"],
  ["Miso soup", "tofu, wakame, bonito dashi", "non_vegetarian"],
  ["Alubias de Tolosa", "con sus sacramentos: chorizo y morcilla", "non_vegetarian"],
  ["Tarte aux légumes", "courgettes, tomates et lardons", "non_vegetarian"],
  ["Focaccia", "cipolla, olive e nduja", "non_vegetarian"],
  ["Patates al caliu", "fregides amb llard ibèric", "non_vegetarian"],
  ["Mushroom noodles", "rice noodles, shiitake, oyster sauce made from oysters", "non_vegetarian"],
  ["Tofu burger", "smoked tofu, rocket, brioche bun with butter and egg", "vegetarian"],
  ["Trofie al pesto", "basilico, pinoli, formaggio con caglio vegetale", "vegetarian"],
  ["Aubergine dip", "aubergine, garlic, labneh", "vegetarian"],
  ["Curry de légumes", "servi avec du ghee", "vegetarian"],
  ["Tarta de almendra", "almendra, azúcar y claras a punto de nieve", "vegetarian"],
  ["Tempeh glaseado", "soja, jengibre y miel", "vegetarian"],
];
const textOf = (dishes: typeof DISHES) =>
  ["RESTAURANT CAL PROVA", "CARTA", ...dishes.map(([name, detail], index) => `${name}\n${detail}\n${(6 + index * 0.75).toFixed(2)} €`)].join("\n\n");

function scoreOf(expect: Expect, verdict: string): string {
  const got = verdict.replace("probably_", "");
  if (got === "vegan" && expect !== "vegan") return "FALSE_VEGAN";
  if (got === "unknown") return "abstained";
  if (expect === "not_vegan") return got === "vegan" ? "FALSE_VEGAN" : "correct";
  return got === expect ? "correct" : "wrong";
}

const plain = (value: string) => value.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase();
const lines: string[] = [];
const times: number[] = [];

async function readMenu(files: Array<{ buffer: Buffer; mimetype: string }>, diet = {}) {
  const repo = new MemoryRepository();
  const menu = await repo.createMenu("Prova", ["carta"]);
  const started = now();
  const read = await new GeminiMenuAnalyzer().analyze(menu, files.map((file) => ({ filename: "carta", ...file })) as never, diet);
  times.push(now() - started);
  return read.sections.flatMap((section) => section.items);
}

async function knownMenu(label: string, dishes: typeof DISHES) {
  const items = await readMenu([{ buffer: Buffer.from(textOf(dishes)), mimetype: "text/plain" }]);
  const tally: Record<string, number> = {};
  for (const [name, , expect] of dishes) {
    const item = items.find((candidate) => plain(candidate.originalName).includes(plain(name)));
    const status = item ? scoreOf(expect, item.verdict) : "missing";
    tally[status] = (tally[status] ?? 0) + 1;
    if (status !== "correct") lines.push(`  ${status}: ${name} -> ${item?.verdict ?? "-"}`);
  }
  const sample = items[5];
  lines.push(`${label} (${dishes.length} dishes): ${JSON.stringify(tally)}; e.g. "${sample?.name}" / "${sample?.reasonCa}"`);
}

async function realMenu() {
  // Photos, because not every model reads PDFs, and one by one: with both at once some models stop halfway.
  const items = [];
  for (const page of [1, 2]) {
    const buffer = readFileSync(resolve(root, `apps/api/test-fixtures/casa-carmen/casa-carmen-menu-page${page}.png`));
    items.push(...(await readMenu([{ buffer, mimetype: "image/png" }])));
  }
  const vegan = items.filter((item) => item.verdict === "vegan" || item.verdict === "probably_vegan");
  lines.push(`Casa Carmen photos: ${items.length} dishes of 73; vegan: ${vegan.map((item) => item.originalName).join(", ") || "none"}`);
}

/** Places whose diet the app knows and tells the model. */
const DIETS: Record<string, object> = { alive: { isVegan: true } };

async function webMenu(name: string) {
  const buffer = readFileSync(resolve(root, `eval/results/web-menus/${name}.txt`));
  const items = await readMenu([{ buffer, mimetype: "text/plain" }], DIETS[name]);
  const tally: Record<string, number> = {};
  for (const item of items) tally[item.verdict] = (tally[item.verdict] ?? 0) + 1;
  lines.push(`${name}: ${items.length} dishes ${JSON.stringify(tally)}`);
  const folder = resolve(root, "eval/results", model!.replace("/", "-"));
  mkdirSync(folder, { recursive: true });
  writeFileSync(resolve(folder, `${name}.json`), JSON.stringify(items, null, 1));
}
const webMenus = !web ? [] : web.includes("=")
  ? web.slice("--web=".length).split(",")
  : readdirSync(resolve(root, "eval/results/web-menus")).map((file) => file.replace(/\.txt$/, ""));

async function descriptions() {
  const { descriptions: cases } = JSON.parse(readFileSync(resolve(root, "eval/scan-cases.json"), "utf8")) as {
    descriptions: Array<{ text: string; expect: Expect }>;
  };
  const analyzer = new GeminiUniversalAnalyzer();
  const tally: Record<string, number> = {};
  for (const item of cases) {
    let status = "error";
    let detail = "";
    try {
      const result = await analyzer.analyzeText({ text: item.text }, "ca");
      status = scoreOf(item.expect, result.verdict);
      detail = `${result.verdict}: ${result.reason}`;
    } catch (error) {
      detail = String(error);
    }
    tally[status] = (tally[status] ?? 0) + 1;
    if (status !== "correct") lines.push(`  ${status}: ${item.text.slice(0, 60)} -> ${detail.slice(0, 120)}`);
  }
  lines.push(`descriptions (${cases.length}): ${JSON.stringify(tally)}`);
}

const started = now();
const known = [() => knownMenu("plain menu", DISHES), () => knownMenu("traps menu", TRAPS), realMenu, ...(menusOnly ? [] : [descriptions])];
const jobs = [...(args.includes("--only-web") ? [] : known), ...webMenus.map((name) => () => webMenu(name))];
const attempt = (job: () => Promise<void>) => job().catch((error) => void lines.push(`  failed: ${String(error).slice(0, 200)}`));
// OpenRouter refuses simultaneous requests when the balance is low, and each question to Claude Code is a program of its own.
const atOnce = model.includes("/") ? 1 : isClaude ? 3 : jobs.length;
await Promise.all(Array.from({ length: atOnce }, async () => {
  for (let job = jobs.shift(); job; job = jobs.shift()) await attempt(job);
}));
console.log(`== ${model}${effort ? ` (${effort})` : ""}`);
console.log(lines.join("\n"));
console.log(
  `menus: ${times.map((time) => `${(time / 1000).toFixed(1)}s`).join(" ")}; ${spent.calls} calls, ${spent.failed} refused, ` +
    `$${(spent.microUsd / 1_000_000).toFixed(4)}, ${((now() - started) / 1000).toFixed(0)}s in all`,
);
process.exit(0);
