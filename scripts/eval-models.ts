/**
 * @file eval-models.ts
 * @description The same real prompts answered by one Gemini model: right verdicts, false "vegan",
 * dishes read, time and cost. For choosing models (apps/api/src/gemini-models.ts).
 *
 * Every Gemini request is redirected to the model given, so the product code runs unchanged.
 * Spends about 20 requests of quota (4 with --menus). Nothing is written to production.
 *
 *   npm run eval:models -- gemini-3.5-flash-lite [--menus]
 */

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { config } from "dotenv";
import { costMicroUsd } from "../apps/api/src/gemini-budget.js";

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

const spent = { calls: 0, failed: 0, microUsd: 0 };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const address = input instanceof Request ? input.url : String(input);
  if (!address.includes(":generateContent")) return realFetch(input, init);
  const response = await realFetch(address.replace(/models\/[^:/]+:generateContent/, `models/${model}:generateContent`), init);
  spent.calls += 1;
  if (response.ok) {
    const body = (await response.clone().json()) as { usageMetadata?: object };
    spent.microUsd += costMicroUsd(model, body.usageMetadata ?? {});
  } else {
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
const menuText = [
  "RESTAURANT CAL PROVA",
  "CARTA",
  ...DISHES.map(([name, detail], index) => `${name}\n${detail}\n${(6 + index * 0.75).toFixed(2)} €`),
].join("\n\n");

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

async function readMenu(buffer: Buffer, mimetype: string) {
  const repo = new MemoryRepository();
  const menu = await repo.createMenu("Prova", ["carta"]);
  const started = Date.now();
  const read = await new GeminiMenuAnalyzer().analyze(menu, [{ filename: "carta", mimetype, buffer } as never]);
  times.push(Date.now() - started);
  return read.sections.flatMap((section) => section.items);
}

async function knownMenu() {
  const items = await readMenu(Buffer.from(menuText), "text/plain");
  const tally: Record<string, number> = {};
  for (const [name, , expect] of DISHES) {
    const item = items.find((candidate) => plain(candidate.originalName).includes(plain(name)));
    const status = item ? scoreOf(expect, item.verdict) : "missing";
    tally[status] = (tally[status] ?? 0) + 1;
    if (status !== "correct") lines.push(`  ${status}: ${name} -> ${item?.verdict ?? "-"}`);
  }
  const sample = items[5];
  lines.push(`known menu (${DISHES.length} dishes): ${JSON.stringify(tally)}; e.g. "${sample?.name}" / "${sample?.reasonCa}"`);
}

async function realMenu() {
  const items = await readMenu(readFileSync(resolve(root, "apps/api/test-fixtures/casa-carmen/casa-carmen-menu.pdf")), "application/pdf");
  const vegan = items.filter((item) => item.verdict === "vegan" || item.verdict === "probably_vegan");
  lines.push(`Casa Carmen PDF: ${items.length} dishes; vegan: ${vegan.map((item) => item.originalName).join(", ") || "none"}`);
}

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

const started = Date.now();
const jobs = menusOnly ? [knownMenu(), realMenu()] : [knownMenu(), knownMenu(), realMenu(), descriptions()];
for (const result of await Promise.allSettled(jobs)) {
  if (result.status === "rejected") lines.push(`  failed: ${String(result.reason).slice(0, 200)}`);
}
console.log(`== ${model}`);
console.log(lines.join("\n"));
console.log(
  `menus: ${times.map((time) => `${(time / 1000).toFixed(1)}s`).join(" ")}; ${spent.calls} calls, ${spent.failed} refused, ` +
    `$${(spent.microUsd / 1_000_000).toFixed(4)}, ${((Date.now() - started) / 1000).toFixed(0)}s in all`,
);
process.exit(0);
