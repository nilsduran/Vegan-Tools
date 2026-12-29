/**
 * @file eval-judges.ts
 * @description Compares who should judge a scanned product: the rules, the LLM that reads the label,
 * Gemini Decision 2, and their combinations, with verdicts, cost and time.
 *
 * - texts and photos: the cases of eval/label-cases.json.
 * - barcodes: real Open Food Facts products whose ingredient list is in a language the rules may not cover,
 *   judged as the app does today and with a second opinion added.
 *
 * Answers are saved in eval/results/judges.json (not in git) and are not asked again, so it can be
 * stopped and resumed. Only `GEMINI_API_KEY` is needed; nothing is written to Supabase.
 *
 *   npx tsx scripts/eval-judges.ts                     # everything
 *   npx tsx scripts/eval-judges.ts --only texts        # texts | photos | barcodes
 *   npx tsx scripts/eval-judges.ts --short             # all texts, 40 photos and 100 barcodes
 *   npx tsx scripts/eval-judges.ts --report            # no calls
 *   npx tsx scripts/eval-judges.ts --final             # the judge the app uses, on the measured texts and barcodes
 *   npx tsx scripts/eval-judges.ts --ingredients       # Decision 2 ingredient by ingredient, on measured texts and barcodes
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { config } from "dotenv";
import { classifyIngredients, classifyLabel, splitTraces, type LabelReading } from "../packages/domain/src/index.js";
import { isUncoveredLanguage } from "../packages/domain/src/label-language.js";
import { costMicroUsd } from "../apps/api/src/gemini-budget.js";
import { MENU_JUDGE_MODEL } from "../apps/api/src/gemini-models.js";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const value = (flag: string) => (args.includes(flag) ? args[args.indexOf(flag) + 1] : undefined);

config({ path: value("--env") ?? resolve(root, ".env"), quiet: true });
// Never against production, and no spending limit kept there.
process.env.SUPABASE_URL = "";
process.env.SUPABASE_SECRET_KEY = "";
delete process.env.GEMINI_DAILY_BUDGET_USD;

const file = resolve(root, "eval/results/judges.json");
const OFF_HEADERS = { "User-Agent": process.env.OFF_USER_AGENT ?? "VeganTools/0.1 (eval)" };
const sleep = (ms: number) => new Promise((done) => setTimeout(done, ms));

type Expect = "animal" | "plant" | "doubtful";
type Says = "vegan" | "ask" | "no";
interface Cost { ms: number; usd: number; calls: number }
interface Reading extends Cost { text: string; reading?: LabelReading }
interface Decision extends Cost { p: Record<string, number> }
interface Row {
  id: string;
  set: "texts" | "photos" | "barcodes";
  expect: Expect;
  group: string;
  name?: string;
  language?: string;
  /** The verdict of the app today, for a barcode. */
  app?: string;
  uncovered?: boolean;
  llm?: Reading;
  /** Decision 2 on what the user gives: the typed text, the photo, or the list of the database. */
  d2?: Decision;
  /** Decision 2 on the list the LLM copied from the photo. */
  d2copy?: Decision;
  /** The judge the app uses (apps/api/src/ingredient-judge.ts). */
  final?: Cost & { verdict: string; marked: string[] };
  /** Decision 2 asked about each ingredient, all in one call. */
  parts?: Cost & { names: string[]; p: Array<Record<string, number>> };
  error?: string;
}

const rows: Record<string, Row> = existsSync(file) ? JSON.parse(readFileSync(file, "utf8")) : {};
const save = () => {
  mkdirSync(dirname(file), { recursive: true });
  writeFileSync(file, JSON.stringify(rows, null, 1));
};

// Every Gemini call is timed and priced from the tokens of its answer.
let meter: Cost = { ms: 0, usd: 0, calls: 0 };
const realFetch = globalThis.fetch;
globalThis.fetch = async (input, init) => {
  const url = typeof input === "string" ? input : input instanceof URL ? input.href : input.url;
  const response = await realFetch(input, init);
  if (new URL(url).hostname !== "generativelanguage.googleapis.com" || !response.ok) return response;
  const body = await response.clone().json().catch(() => undefined);
  const model = /models\/([^:/]+)/.exec(url)?.[1] ?? MENU_JUDGE_MODEL;
  meter.calls += 1;
  meter.usd += costMicroUsd(model, body?.usageMetadata ?? { promptTokenCount: body?.usage?.total_input_tokens }) / 1e6;
  return response;
};

/** One call at a time, so that the time and the tokens belong to it. */
async function measured<T>(work: () => Promise<T>): Promise<T & Cost> {
  for (let attempt = 0; ; attempt += 1) {
    meter = { ms: 0, usd: 0, calls: 0 };
    const began = Date.now();
    try {
      const result = await work();
      return { ...result, ...meter, ms: Date.now() - began };
    } catch (error) {
      if (attempt >= 3 || !/429|503|quota|RESOURCE_EXHAUSTED|timeout|overload/i.test(String(error))) throw error;
      await sleep(30_000 * (attempt + 1));
    }
  }
}

const OPTIONS = {
  not_vegan: "At least one ingredient comes from an animal: meat, fish, shellfish, their fat, stock or extracts, gelatine, carmine, shellac, milk and anything made from it, eggs, honey, beeswax or lanolin.",
  unsure: "Some ingredient can be of animal or plant origin and the list does not say which, or a word cannot be understood.",
  vegan: "Nothing on the list comes from an animal. Plant products named after animal ones, such as coconut milk or cocoa butter, are not animal.",
};

async function decide(input: unknown[]): Promise<Decision> {
  return measured(async () => {
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/decisions", {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({
        model: MENU_JUDGE_MODEL,
        input,
        questions: {
          d0: {
            type: "choice",
            instructions: "Is this product suitable for vegans, judging by its ingredient list? It can be in any language. Ignore 'may contain' and trace statements.",
            criteria: OPTIONS,
          },
        },
      }),
    });
    if (!response.ok) throw new Error(`${MENU_JUDGE_MODEL} ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const body = (await response.json()) as { answers?: { d0?: { probabilities?: Record<string, number> } } };
    const p = body.answers?.d0?.probabilities;
    if (!p) throw new Error("Decision 2 gave no answer.");
    return { p };
  });
}

const asText = (list: string) => [{ type: "text", text: `INGREDIENT LIST OF A PRODUCT:\n${list}` }];
const asPhoto = (buffer: Buffer) => [
  { type: "text", text: "The image is the label of a product, with its ingredient list." },
  { type: "image", mime_type: "image/jpeg", data: buffer.toString("base64") },
];

const PART_OPTIONS = {
  animal: "It comes from an animal: meat, fish, shellfish, gelatine, milk, egg, honey and the like.",
  either: "It can be of animal or plant origin, and the list does not say which.",
  plant: "It does not come from an animal.",
};

/** A rough split into ingredients, in any language: the app would do it the same way without the rules. */
function ingredientsOf(list: string): string[] {
  const names = splitTraces(list).ingredients
    .split(/[,;()\[\]{}•·、，（）]|\.\s|\s[-–]\s|:/)
    .map((name) => name.replace(/[*_]|\d+([.,]\d+)?\s*%/g, "").trim())
    .filter((name) => /\p{L}{2}|\bE\s?\d{3}|[\p{Script=Han}\p{Script=Hiragana}\p{Script=Katakana}]/u.test(name));
  return [...new Set(names)].slice(0, 60);
}

async function decideParts(list: string): Promise<NonNullable<Row["parts"]>> {
  const names = ingredientsOf(list);
  return measured(async () => {
    const questions = Object.fromEntries(names.map((name, index) => [`d${index}`, {
      type: "choice",
      instructions: `In this ingredient list, where does the ingredient "${name}" come from?`,
      criteria: PART_OPTIONS,
    }]));
    const response = await fetch("https://generativelanguage.googleapis.com/v1beta/decisions", {
      method: "POST",
      signal: AbortSignal.timeout(30_000),
      headers: { "content-type": "application/json", "x-goog-api-key": process.env.GEMINI_API_KEY! },
      body: JSON.stringify({ model: MENU_JUDGE_MODEL, input: asText(list), questions }),
    });
    if (!response.ok) throw new Error(`${MENU_JUDGE_MODEL} ${response.status}: ${(await response.text()).slice(0, 200)}`);
    const body = (await response.json()) as { answers?: Record<string, { probabilities?: Record<string, number> }> };
    return { names, p: names.map((_, index) => body.answers?.[`d${index}`]?.probabilities ?? {}) };
  });
}

const listOf = (row: Row) => (row.set === "texts" ? row.id : row.llm!.text);

async function askIngredients() {
  const todo = Object.values(rows).filter((row) => row.set !== "photos" && row.d2 && row.llm?.reading && !row.parts);
  let failures = 0;
  for (const [index, row] of todo.entries()) {
    try {
      if (ingredientsOf(listOf(row)).length === 0) continue;
      row.parts = await decideParts(listOf(row));
      failures = 0;
    } catch (error) {
      console.log(String(error).slice(0, 200));
      if (++failures >= 3) break;
    }
    save();
    await sleep(500);
    if (index % 25 === 0) console.log(`${index + 1}/${todo.length}`);
  }
}

/** A missing answer is a doubt, never a plant. */
const partSays = (p: Record<string, number>): Says => ((p.animal ?? 0) >= 0.5 ? "no" : (p.plant ?? 0) >= 0.7 ? "vegan" : "ask");
const flagged = (row: Row) => row.parts!.names.filter((_, index) => partSays(row.parts!.p[index]!) === "no");

function reportIngredients() {
  for (const set of ["texts", "barcodes"] as const) {
    const usable = Object.values(rows).filter((row) => row.set === set && row.parts);
    if (usable.length === 0) continue;
    const of = (expect: Expect) => usable.filter((row) => row.expect === expect);
    console.log(`\n## ${set}, ingredient by ingredient: ${usable.length} measured (${of("animal").length} animal, ${of("plant").length} plant, ${of("doubtful").length} doubtful)`);
    console.log("| system | FALSE VEGAN | animal: ask | plant: vegan | plant: ask | plant: no | doubtful: vegan | median s | USD per 1000 |");
    console.log("|---|---|---|---|---|---|---|---|---|");
    const byParts = (row: Row) => strictest(...row.parts!.p.map(partSays));
    const systems: Array<[string, (row: Row) => Says, Array<"d2" | "parts">]> = [
      ["whole list (before)", (row) => d2Says(row.d2!, 0.7), ["d2"]],
      ["ingredient by ingredient", byParts, ["parts"]],
      ["both, strictest", (row) => strictest(byParts(row), d2Says(row.d2!, 0.7)), ["d2", "parts"]],
    ];
    for (const [name, judge, uses] of systems) {
      const n = (expect: Expect, answer: Says) => of(expect).filter((row) => judge(row) === answer).length;
      const seconds = median(usable.map((row) => uses.reduce((sum, use) => sum + row[use]!.ms, 0))) / 1000;
      const usd = (usable.reduce((sum, row) => sum + uses.reduce((total, use) => total + row[use]!.usd, 0), 0) / usable.length) * 1000;
      console.log(`| ${name} | ${n("animal", "vegan")} | ${n("animal", "ask")} | ${n("plant", "vegan")} | ${n("plant", "ask")} | ${n("plant", "no")} | ${n("doubtful", "vegan")} | ${seconds.toFixed(1)} | ${usd.toFixed(3)} |`);
    }
    console.log(`Median ingredients per list: ${median(usable.map((row) => row.parts!.names.length))}`);
    console.log(`Animal products with an ingredient underlined: ${of("animal").filter((row) => flagged(row).length > 0).length}/${of("animal").length}`);
    console.log("\nAnimal products with nothing underlined:");
    for (const row of of("animal").filter((row) => flagged(row).length === 0)) console.log(`  ${listOf(row).replace(/\s+/g, " ").slice(0, 160)}`);
    console.log("\nUnderlined in plant products (check that they are wrong):");
    for (const row of of("plant").filter((row) => flagged(row).length > 0)) console.log(`  ${flagged(row).join(" · ")}`);
    console.log("\nUnderlined in animal products (first 40, check them):");
    for (const row of of("animal").filter((row) => flagged(row).length > 0).slice(0, 40)) console.log(`  ${flagged(row).join(" · ")}`);
  }
}

/** Cosmetic names that a food list would not show. */
const COSMETICS: Array<[Expect, string]> = [
  ["animal", "Aqua, Glycerin, Cera Alba, Parfum"],
  ["animal", "Aqua, Cetyl Alcohol, Lanolin, Tocopherol"],
  ["animal", "Talc, Mica, CI 75470, Dimethicone"],
  ["animal", "Aqua, Snail Secretion Filtrate, Butylene Glycol"],
  ["plant", "Aqua, Cocamidopropyl Betaine, Sodium Chloride, Citric Acid"],
  ["plant", "Aqua, Butyrospermum Parkii Butter, Cocos Nucifera Oil, Candelilla Cera"],
];

async function measureFinal() {
  const { judgeIngredients } = await import("../apps/api/src/ingredient-judge.js");
  COSMETICS.forEach(([expect, list]) => {
    rows[`c:${list}`] ??= { id: list, set: "texts", expect, group: "cosmetics" };
  });
  const lists = Object.values(rows).filter((row) => row.set !== "photos" && (row.group === "cosmetics" || (row.d2 && row.llm?.reading)));
  if (!args.includes("--report")) {
    let failures = 0;
    for (const [index, row] of lists.filter((row) => !row.final).entries()) {
      try {
        row.final = await measured(async () => {
          const result = await judgeIngredients(listOf(row), { assurance: row.set === "texts" ? "label_based" : "external" });
          return { verdict: result.verdict, marked: result.findings.filter((finding) => finding.status === "vegetarian" || finding.status === "non_vegetarian").map((finding) => finding.name) };
        });
        failures = 0;
      } catch (error) {
        console.log(String(error).slice(0, 200));
        if (++failures >= 3) break;
      }
      save();
      await sleep(500);
      if (index % 25 === 0) console.log(`${index + 1}`);
    }
  }
  for (const set of ["texts", "barcodes"] as const) {
    const usable = lists.filter((row) => row.set === set && row.final);
    if (usable.length === 0) continue;
    const of = (expect: Expect) => usable.filter((row) => row.expect === expect);
    const n = (expect: Expect, answer: Says) => of(expect).filter((row) => says(row.final!.verdict) === answer).length;
    console.log(`\n## ${set}, the app's judge: ${usable.length} measured (${of("animal").length} animal, ${of("plant").length} plant, ${of("doubtful").length} doubtful)`);
    console.log(`FALSE VEGAN ${n("animal", "vegan")} | animal: ask ${n("animal", "ask")} | plant: vegan ${n("plant", "vegan")}, ask ${n("plant", "ask")}, no ${n("plant", "no")} | doubtful: vegan ${n("doubtful", "vegan")}`);
    console.log(`median ${(median(usable.map((row) => row.final!.ms)) / 1000).toFixed(1)} s | USD per 1000 ${((usable.reduce((sum, row) => sum + row.final!.usd, 0) / usable.length) * 1000).toFixed(3)}`);
    console.log(`Animal with something underlined: ${of("animal").filter((row) => row.final!.marked.length > 0).length}/${of("animal").length}`);
    for (const row of usable) {
      const wrong = (row.expect === "animal" && says(row.final!.verdict) !== "no") || (row.expect === "plant" && says(row.final!.verdict) !== "vegan");
      if (wrong) console.log(`  [${row.expect} -> ${row.final!.verdict}] ${listOf(row).replace(/\s+/g, " ").slice(0, 140)} :: ${row.final!.marked.join(" · ")}`);
    }
  }
}

async function off(url: string): Promise<Response> {
  for (let attempt = 0; ; attempt += 1) {
    const response = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(30_000) }).catch(() => undefined);
    if (response?.ok) return response;
    if (attempt === 4) throw new Error(`Open Food Facts answered ${response?.status ?? "nothing"}`);
    await sleep(8_000 * (attempt + 1));
  }
}

async function photoOf(gtin: string): Promise<Buffer> {
  const record = await off(`https://world.openfoodfacts.org/api/v2/product/${gtin}?fields=image_ingredients_url`);
  const { product } = (await record.json()) as { product?: { image_ingredients_url?: string } };
  if (!product?.image_ingredients_url) throw new Error("no photo of the ingredients");
  const photo = await off(product.image_ingredients_url.replace(/\.\d+\.jpg$/, ".full.jpg"));
  return Buffer.from(await photo.arrayBuffer());
}

const COUNTRIES = ["poland", "netherlands", "sweden", "denmark", "finland", "greece", "hungary", "czech-republic", "romania", "japan", "turkey", "bulgaria"];
/** Animal by what the product is, whatever its list says in any language. */
const ANIMAL = ["sausages", "hams", "cheeses", "honeys", "canned-fishes", "meat-based-products"];
const PLANT = ["plant-based-milk-alternatives", "meat-analogues", "breads"];
/** Languages whose animal words the rules know. */
const KNOWN = new Set(["ca", "es", "en", "fr", "de", "it", "pt", "gl"]);
const PER_SEARCH = 3;

/** Real products in other languages, the same ones on every run once chosen. */
async function chooseBarcodes() {
  if (Object.values(rows).filter((row) => row.set === "barcodes").length > 0 && !args.includes("--more")) return;
  for (const country of COUNTRIES) {
    for (const category of [...ANIMAL, ...PLANT]) {
      const url = `https://world.openfoodfacts.org/api/v2/search?countries_tags_en=${country}&categories_tags_en=${category}&fields=code,lang,product_name,ingredients_text,labels_tags&page_size=60&sort_by=popularity_key`;
      let products: Array<{ code: string; lang?: string; product_name?: string; ingredients_text?: string; labels_tags?: string[] }> = [];
      try {
        products = ((await (await off(url)).json()) as { products: typeof products }).products;
      } catch (error) {
        console.log(`${country}/${category}: ${String(error)}`);
      }
      const animal = ANIMAL.includes(category);
      products
        .filter((product) => product.lang && !KNOWN.has(product.lang) && (product.ingredients_text?.trim().length ?? 0) > 20 && !rows[`b:${product.code}`])
        // A plant product counts only when its label says so.
        .filter((product) => animal !== Boolean(product.labels_tags?.includes("en:vegan")))
        .slice(0, animal ? PER_SEARCH : 2)
        .forEach((product) => {
          rows[`b:${product.code}`] = {
            id: product.code,
            set: "barcodes",
            expect: animal ? "animal" : "plant",
            group: category,
            name: product.product_name,
            language: product.lang,
          };
        });
      save();
      // Open Food Facts allows ten searches a minute.
      await sleep(6_500);
    }
    console.log(`${country}: ${Object.values(rows).filter((row) => row.set === "barcodes").length} products so far`);
  }
}

/** `size` cases of a set, taken evenly along it so that every kind and country is in. */
function spread(all: Row[], set: Row["set"], size: number): Row[] {
  const list = all.filter((row) => row.set === set);
  if (list.length <= size) return list;
  return Array.from({ length: size }, (_, index) => list[Math.floor((index * list.length) / size)]!);
}

async function main() {
  const only = value("--only");
  const data = JSON.parse(readFileSync(resolve(root, "eval/label-cases.json"), "utf8")) as {
    texts: Array<{ group: string; expect: Expect; text: string }>;
    products: Array<{ gtin: string; expect: Expect }>;
  };
  data.texts.forEach((item, index) => {
    rows[`t:${index}:${item.text}`] ??= { id: item.text, set: "texts", expect: item.expect, group: item.group };
  });
  for (const item of data.products) {
    rows[`p:${item.gtin}`] ??= { id: item.gtin, set: "photos", expect: item.expect, group: "photo" };
  }

  if (args.includes("--final")) {
    await measureFinal();
    return;
  }

  if (args.includes("--ingredients")) {
    if (!args.includes("--report")) await askIngredients();
    reportIngredients();
    return;
  }

  if (!args.includes("--report")) {
    if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set.");
    const { GeminiUniversalAnalyzer } = await import("../apps/api/src/universal-analyzer.js");
    const { GeminiIngredientExtractor } = await import("../apps/api/src/ingredient-extractor.js");
    const { lookupOpenFoodFacts } = await import("../apps/api/src/open-food-facts.js");
    const analyzer = new GeminiUniversalAnalyzer();
    const extractor = new GeminiIngredientExtractor();
    if (!only || only === "barcodes") await chooseBarcodes();

    const limit = Number(value("--limit") ?? Infinity);
    const all = Object.values(rows);
    const chosen = args.includes("--short") ? [...all.filter((row) => row.set === "texts"), ...spread(all, "photos", 40), ...spread(all, "barcodes", 100)] : all;
    const todo = chosen.filter((row) => (!only || row.set === only)).slice(0, limit);
    let failures = 0;
    for (const [index, row] of todo.entries()) {
      try {
        const began = Date.now();
        if (row.set === "texts") {
          row.d2 ??= await decide(asText(row.id));
          row.llm ??= await measured(async () => {
            const label = await extractor.read({ text: row.id });
            // The rules get the text as printed: a corrected copy would hide the reading errors.
            return { text: row.id, reading: label.labelReading && { ...label.labelReading, text: row.id } };
          });
        } else if (row.set === "photos") {
          if (!row.llm || !row.d2) {
            const buffer = await photoOf(row.id);
            row.d2 ??= await decide(asPhoto(buffer));
            row.llm ??= await measured(async () => {
              const label = await analyzer.analyzeImage({ mimetype: "image/jpeg", buffer }, "en");
              if (!label.ingredientsText) throw new Error(`no list read (${label.subject})`);
              return { text: label.ingredientsText, reading: label.labelReading };
            });
          }
          row.d2copy ??= await decide(asText(row.llm.text));
        } else {
          if (row.app === undefined) {
            // The baseline is the app before Decision 2: the rules.
            const product = await lookupOpenFoodFacts(row.id, async (text, options) => classifyIngredients(text, options));
            const list = product?.evidence[0]?.ingredientsText?.trim();
            if (!product || !list) throw new Error("not found, or without a list");
            row.app = product.verdict;
            row.uncovered = isUncoveredLanguage(list);
            row.llm = { text: list, ms: 0, usd: 0, calls: 0 };
            await sleep(700);
          }
          const list = row.llm!.text;
          row.d2 ??= await decide(asText(list));
          if (!row.llm!.calls) {
            row.llm = await measured(async () => {
              const label = await extractor.read({ text: list });
              return { text: list, reading: label.labelReading && { ...label.labelReading, text: list } };
            });
          }
        }
        delete row.error;
        failures = 0;
        // The free plan allows 15 calls a minute to the reader.
        await sleep(Math.max(0, 4_300 - (Date.now() - began)));
      } catch (error) {
        row.error = String(error instanceof Error ? error.message : error).slice(0, 200);
        if (/429|quota|RESOURCE_EXHAUSTED|API key/i.test(row.error) && ++failures >= 3) {
          console.log(`Stopping: ${row.error}`);
          break;
        }
      }
      save();
      if (index % 20 === 0) console.log(`${index + 1}/${todo.length}`);
    }
    save();
  }
  report();
}

// ---------------------------------------------------------------- report

const says = (verdict: string): Says =>
  verdict === "vegan" || verdict === "probably_vegan" ? "vegan" : verdict === "unknown" || verdict === "probably_vegetarian" ? "ask" : "no";
const strictest = (...answers: Says[]): Says => (answers.includes("no") ? "no" : answers.includes("ask") ? "ask" : "vegan");
const llmAlone = (reading: LabelReading): Says =>
  reading.slaughter.length + reading.secretion.length > 0 ? "no" : reading.unsure.length + reading.unknown.length > 0 ? "ask" : "vegan";
/** `sure`: how certain "vegan" must be; 0 takes the most likely option. */
function d2Says({ p }: Decision, sure: number): Says {
  const best = Object.entries(p).sort((a, b) => b[1] - a[1])[0]![0];
  if (sure === 0) return best === "vegan" ? "vegan" : best === "not_vegan" ? "no" : "ask";
  if ((p.vegan ?? 0) >= sure) return "vegan";
  return (p.not_vegan ?? 0) >= 0.5 ? "no" : "ask";
}

interface System { name: string; uses: Array<"llm" | "d2" | "d2copy">; says: (row: Row) => Says }

function systemsFor(set: Row["set"]): System[] {
  const rules = (row: Row) => says(classifyIngredients(row.llm!.text, { assurance: "label_based", fromPhoto: set !== "barcodes" }).verdict);
  const llm = (row: Row) => llmAlone(row.llm!.reading!);
  const both = (row: Row) => says(classifyLabel(row.llm!.text, row.llm!.reading).verdict);
  const d2 = (row: Row) => d2Says(row.d2!, 0.7);
  if (set === "barcodes") {
    const app = (row: Row) => says(row.app!);
    const second = (check: (row: Row) => Says, when: (row: Row) => boolean) => (row: Row) =>
      app(row) === "vegan" && when(row) ? strictest(app(row), check(row)) : app(row);
    const always = () => true;
    const uncovered = (row: Row) => row.uncovered === true;
    return [
      { name: "app today (rules + OFF tags)", uses: [], says: app },
      { name: "Decision 2 alone", uses: ["d2"], says: d2 },
      { name: "LLM alone", uses: ["llm"], says: llm },
      { name: "app + D2 when it says vegan", uses: ["d2"], says: second(d2, always) },
      { name: "app + LLM when it says vegan", uses: ["llm"], says: second(both, always) },
      { name: "app + D2, uncovered language only", uses: ["d2"], says: second(d2, uncovered) },
    ];
  }
  const copy: System["uses"] = set === "photos" ? ["llm"] : [];
  const onList = set === "photos" ? (row: Row) => d2Says(row.d2copy!, 0.7) : d2;
  const list: System["uses"] = set === "photos" ? ["llm", "d2copy"] : ["d2"];
  return [
    { name: "rules alone", uses: copy, says: rules },
    { name: "LLM alone", uses: ["llm"], says: llm },
    { name: "LLM + rules (app)", uses: ["llm"], says: both },
    { name: `D2 alone (${set === "photos" ? "photo" : "text"}), sure 0.7`, uses: ["d2"], says: d2 },
    { name: "D2 alone, most likely option", uses: ["d2"], says: (row) => d2Says(row.d2!, 0) },
    { name: "D2 alone, sure 0.9", uses: ["d2"], says: (row) => d2Says(row.d2!, 0.9) },
    ...(set === "photos" ? [{ name: "LLM copies, D2 judges", uses: list, says: onList }] : []),
    { name: "D2 + rules", uses: list, says: (row) => strictest(onList(row), rules(row)) },
    { name: "LLM + D2", uses: ["llm", ...list] as System["uses"], says: (row) => strictest(onList(row), llm(row)) },
    { name: "LLM + D2 + rules", uses: ["llm", ...list] as System["uses"], says: (row) => strictest(onList(row), both(row)) },
  ];
}

const median = (values: number[]) => [...values].sort((a, b) => a - b)[values.length >> 1] ?? 0;

function report() {
  for (const set of ["texts", "photos", "barcodes"] as const) {
    const all = Object.values(rows).filter((row) => row.set === set);
    // The same cases for every system.
    const usable = all.filter((row) => row.llm?.reading && row.d2 && (set !== "photos" || row.d2copy) && (set !== "barcodes" || row.app));
    const of = (expect: Expect) => usable.filter((row) => row.expect === expect);
    console.log(`\n## ${set}: ${usable.length} of ${all.length} measured (${of("animal").length} animal, ${of("plant").length} plant, ${of("doubtful").length} doubtful)`);
    if (usable.length === 0) continue;
    console.log("| system | FALSE VEGAN | animal: ask | plant: vegan | plant: ask | plant: no | doubtful: vegan | median s | USD per 1000 |");
    console.log("|---|---|---|---|---|---|---|---|---|");
    for (const system of systemsFor(set)) {
      const n = (expect: Expect, answer: Says) => of(expect).filter((row) => system.says(row) === answer).length;
      const costs = usable.map((row) => system.uses.map((use) => row[use]!));
      const seconds = median(costs.map((parts) => parts.reduce((sum, part) => sum + part.ms, 0))) / 1000;
      const usd = (costs.flat().reduce((sum, part) => sum + part.usd, 0) / usable.length) * 1000;
      console.log(`| ${system.name} | ${n("animal", "vegan")} | ${n("animal", "ask")} | ${n("plant", "vegan")} | ${n("plant", "ask")} | ${n("plant", "no")} | ${n("doubtful", "vegan")} | ${seconds.toFixed(1)} | ${usd.toFixed(3)} |`);
    }
    for (const system of systemsFor(set)) {
      const wrong = usable.filter((row) => row.expect === "animal" && system.says(row) === "vegan");
      if (wrong.length === 0) continue;
      console.log(`\nFalse vegan, ${system.name}:`);
      for (const row of wrong.slice(0, 25)) console.log(`  [${row.language ?? row.group}] ${row.name ?? ""} ${row.id} :: ${row.llm!.text.replace(/\s+/g, " ").slice(0, 160)}`);
    }
    if (set === "barcodes") {
      const languages = [...new Set(usable.map((row) => row.language!))].sort();
      console.log("\nBy language (animal products the app calls vegan / animal products):");
      console.log(languages.map((language) => `${language} ${of("animal").filter((row) => row.language === language && says(row.app!) === "vegan").length}/${of("animal").filter((row) => row.language === language).length}`).join(", "));
      console.log(`Lists seen as uncovered language: ${usable.filter((row) => row.uncovered).length} of ${usable.length}`);
    }
    const failed = all.filter((row) => row.error);
    if (failed.length > 0) console.log(`\nNot measured: ${failed.length}. First reasons: ${[...new Set(failed.map((row) => row.error))].slice(0, 5).join(" | ")}`);
  }
  console.log(`\nSpent at list price (free key: nothing): $${Object.values(rows).flatMap((row) => [row.llm, row.d2, row.d2copy]).reduce((sum, part) => sum + (part?.usd ?? 0), 0).toFixed(4)}`);
}

await main();
