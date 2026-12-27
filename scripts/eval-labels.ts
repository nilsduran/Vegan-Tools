/**
 * @file eval-labels.ts
 * @description Compares three ways of judging an ingredient label: the rules alone, the AI
 * alone and both together (classifyLabel, what the app uses). Cases in eval/label-cases.json:
 *
 * - products: the ingredient photo of real products on Open Food Facts. "plant" has a vegan
 *   label there; "animal" declares milk, egg, fish or shellfish.
 * - texts: labels written for this evaluation, in 15 languages and with reading errors.
 *
 * It calls Gemini once per case, so it is run on demand. The number that must stay at zero
 * is "false vegan". Nothing is stored outside eval/results (not in git).
 *
 *   npm run eval:labels -- products          # or texts
 *   npm run eval:labels -- texts --limit 20
 *   npm run eval:labels -- products --only 8000500310427,3270160717668   # answers not saved
 *   npm run eval:labels -- products --again  # no calls: today's code on the last answers
 */

import { existsSync, mkdirSync, readFileSync, writeFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { classifyIngredients, classifyLabel, type LabelReading } from "../packages/domain/src/index.js";

// Never against production: usage counters stay in memory.
process.env.SUPABASE_URL = "";
process.env.SUPABASE_SECRET_KEY = "";

type Expect = "animal" | "plant" | "doubtful";
interface Case { name: string; group: string; expect: Expect; gtin?: string; text?: string }
/** `verdict`: what the app says when the list could not be copied and there is no text to judge. */
interface Answer { verdict?: string; name: string; text?: string; reading?: LabelReading; error?: string; ms?: number }
type Says = "vegan" | "ask" | "no";

const root = resolve(dirname(fileURLToPath(import.meta.url)), "..");
const args = process.argv.slice(2);
const kind = args[0] === "texts" ? "texts" : "products";
const limit = args.includes("--limit") ? Number(args[args.indexOf("--limit") + 1]) : Infinity;
const only = args.includes("--only") ? args[args.indexOf("--only") + 1]?.split(",") : undefined;
const file = resolve(root, `eval/results/labels-${kind}.json`);
/** The free plan allows 15 calls a minute. */
const SPACING_MS = 4_300;
const OFF_HEADERS = { "User-Agent": process.env.OFF_USER_AGENT ?? "VeganTools/0.1 (support@vegantools.org)" };

const says = (verdict: string): Says =>
  verdict === "vegan" || verdict === "probably_vegan" ? "vegan" : verdict === "unknown" || verdict === "probably_vegetarian" ? "ask" : "no";

function aiAlone(reading: LabelReading): Says {
  if (reading.slaughter.length + reading.secretion.length > 0) return "no";
  return reading.unsure.length + reading.unknown.length > 0 ? "ask" : "vegan";
}

/** The ingredient photo of a product on Open Food Facts, in its original size. */
async function photoOf(gtin: string): Promise<Buffer> {
  const get = async (url: string) => {
    for (let attempt = 0; ; attempt += 1) {
      const response = await fetch(url, { headers: OFF_HEADERS, signal: AbortSignal.timeout(20_000) });
      if (response.ok) return response;
      // Open Food Facts is often busy (503).
      if (response.status < 500 || attempt === 3) throw new Error(`Open Food Facts answered ${response.status}`);
      await new Promise((done) => setTimeout(done, 3_000));
    }
  };
  const record = await get(`https://world.openfoodfacts.org/api/v2/product/${gtin}?fields=image_ingredients_url`);
  const { product } = (await record.json()) as { product?: { image_ingredients_url?: string } };
  if (!product?.image_ingredients_url) throw new Error("no photo of the ingredients");
  const photo = await get(product.image_ingredients_url.replace(/\.\d+\.jpg$/, ".full.jpg"));
  return Buffer.from(await photo.arrayBuffer());
}

async function ask(cases: Case[]): Promise<Answer[]> {
  const { GeminiUniversalAnalyzer } = await import("../apps/api/src/universal-analyzer.js");
  const { GeminiIngredientExtractor } = await import("../apps/api/src/ingredient-extractor.js");
  const analyzer = new GeminiUniversalAnalyzer();
  const extractor = new GeminiIngredientExtractor();
  console.log(`${cases.length} cases, about ${Math.ceil((cases.length * SPACING_MS) / 60_000)} minutes`);
  let quota = false;
  const start = Date.now();
  return Promise.all(cases.map(async (item, index): Promise<Answer> => {
    await new Promise((done) => setTimeout(done, start + index * SPACING_MS - Date.now()));
    if (quota) return { name: item.name, error: "not tried: quota" };
    try {
      if (item.text) {
        const began = Date.now();
        const label = await extractor.read({ text: item.text });
        // The rules get the text as printed: a corrected copy would hide the reading errors.
        return { name: item.name, text: item.text, reading: label.labelReading && { ...label.labelReading, text: item.text }, ms: Date.now() - began };
      }
      const buffer = await photoOf(item.gtin!);
      const began = Date.now();
      const label = await analyzer.analyzeImage({ mimetype: "image/jpeg", buffer }, "en");
      const reading = label.labelReading;
      return { name: item.name, text: label.ingredientsText, reading, ms: Date.now() - began, ...(label.ingredientsText ? {} : label.subject === "ingredient_label" ? { verdict: label.verdict } : { error: `no list read (${label.subject})` }) };
    } catch (error) {
      const message = error instanceof Error ? error.message : String(error);
      if (/429|quota|RESOURCE_EXHAUSTED/i.test(message)) quota = true;
      return { name: item.name, error: message.slice(0, 160) };
    }
  }));
}

async function main() {
  const data = JSON.parse(readFileSync(resolve(root, "eval/label-cases.json"), "utf8"));
  const all: Case[] = kind === "texts"
    ? data.texts.map((item: { group: string; expect: Expect; text: string }) => ({ ...item, name: item.text }))
    : data.products.map((item: { gtin: string; expect: Expect }) => ({ ...item, group: "photo", name: item.gtin }));
  const cases = all.filter((item) => !only || only.includes(item.name)).slice(0, limit);

  let answers: Answer[];
  if (args.includes("--again")) {
    if (!existsSync(file)) throw new Error("There are no saved answers yet.");
    answers = JSON.parse(readFileSync(file, "utf8"));
  } else {
    if (!process.env.GEMINI_API_KEY) throw new Error("GEMINI_API_KEY is not set.");
    answers = await ask(cases);
    if (!only) {
      mkdirSync(dirname(file), { recursive: true });
      writeFileSync(file, JSON.stringify(answers, null, 1));
    }
  }

  const byName = new Map(cases.map((item) => [item.name, item]));
  const systems: Record<string, (answer: Answer) => Says> = {
    "rules alone": ({ text }) => says(classifyIngredients(text!, { assurance: "label_based", fromPhoto: true }).verdict),
    "AI alone": ({ reading }) => aiAlone(reading!),
    "both (the app)": ({ text, reading }) => says(classifyLabel(text!, reading).verdict),
  };
  const usable = answers.filter((answer) => answer.text && answer.reading && byName.has(answer.name));
  let falseVegan = 0;
  for (const group of [...new Set(usable.map((answer) => byName.get(answer.name)!.group))]) {
    const rows = usable.filter((answer) => byName.get(answer.name)!.group === group);
    const count = (expect: Expect) => rows.filter((answer) => byName.get(answer.name)!.expect === expect).length;
    console.log(`\n${group}: ${count("animal")} with animal ingredients, ${count("plant")} plant-based, ${count("doubtful")} doubtful`);
    for (const [system, judge] of Object.entries(systems)) {
      const tally = (expect: Expect, answer: Says) => rows.filter((row) => byName.get(row.name)!.expect === expect && judge(row) === answer).length;
      console.log(`  ${system.padEnd(15)} FALSE VEGAN ${tally("animal", "vegan")} | plant-based said no ${tally("plant", "no")}, ask ${tally("plant", "ask")} | animal said ask ${tally("animal", "ask")} | doubtful said vegan ${tally("doubtful", "vegan")}`);
    }
  }
  console.log("\nMistakes and doubts of both together:");
  for (const answer of usable) {
    const { expect } = byName.get(answer.name)!;
    const result = classifyLabel(answer.text!, answer.reading);
    const verdict = says(result.verdict);
    if (expect === "animal" && verdict === "vegan") falseVegan += 1;
    if ((expect === "animal" && verdict !== "no") || (expect === "plant" && verdict !== "vegan") || (expect === "doubtful" && verdict === "vegan")) {
      console.log(`  [${expect} -> ${result.verdict}] ${answer.name.slice(0, 70)} — ${result.reason}`);
    }
  }
  const wordsOnly = answers.filter((answer) => answer.verdict && byName.has(answer.name));
  if (wordsOnly.length > 0) console.log("\nThe list could not be copied, only its animal words:");
  for (const answer of wordsOnly) {
    const { expect } = byName.get(answer.name)!;
    if (expect === "animal" && says(answer.verdict!) === "vegan") falseVegan += 1;
    console.log(`  [${expect} -> ${answer.verdict}] ${answer.name}`);
  }
  const failed = answers.filter((answer) => !answer.verdict && (!answer.text || !answer.reading));
  if (failed.length > 0) console.log("\nNot measured:\n" + failed.map((answer) => `  ${answer.name.slice(0, 70)}: ${answer.error ?? "no reading"}`).join("\n"));
  const times = answers.flatMap((answer) => answer.ms ?? []).sort((a, b) => a - b);
  if (times.length > 0) console.log(`\nMedian ${times[times.length >> 1]} ms, slowest ${times.at(-1)} ms`);
  // Nothing measured is not a pass.
  if (falseVegan > 0 || usable.length + wordsOnly.length === 0) process.exitCode = 1;
}

await main();
