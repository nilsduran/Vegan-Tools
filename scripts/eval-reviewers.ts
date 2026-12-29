/**
 * @file eval-reviewers.ts
 * @description Which decision model reviews the dishes of a menu best: false "vegan", vegan dishes lost, cost and
 * time over the labelled dishes of eval/menu-dishes.json. Decision models only choose between options, so
 * they can check a reading but not read a menu. Costs about 0.2 cents per model. Nothing is written to production.
 *
 *   npm run eval:reviewers -- gemini-decision-2 typesafe/jev-1.16
 *
 * A name with a slash goes through OpenRouter (OPENROUTER_API_KEY); the others, through Gemini (GEMINI_API_KEY).
 */

import { execSync } from "node:child_process";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { parse } from "dotenv";

interface Dish { menu: string; name: string; text?: string; legend?: string; vegan: boolean }
type Probabilities = Record<string, number>;

const root = resolve(import.meta.dirname, "..");
// In a git worktree, the keys live in the main checkout. Read from the file: Windows can have other keys with the same name.
const common = execSync("git rev-parse --path-format=absolute --git-common-dir", { cwd: root }).toString().trim();
const keys = parse(readFileSync(resolve(common, "..", ".env")));
const models = process.argv.slice(2);
if (models.length === 0) throw new Error("Which models? npm run eval:reviewers -- <model> [<model>...]");
const dishes: Dish[] = JSON.parse(readFileSync(resolve(root, "eval/menu-dishes.json"), "utf8"));

const PER_REQUEST = 25;
const GEMINI_USD_PER_TOKEN = 0.1 / 1e6;
const OPTIONS = {
  a_meat_fish: "Has or normally has meat, fish, stock, lard or gelatine.",
  b_dairy_egg_honey: "Has or normally has dairy, egg or honey.",
  c_depends: "Some restaurants add something of animal origin and others do not; the menu does not say.",
  d_plants: "Only plants, or the menu says it is vegan.",
  e_unclear: "The name does not tell what it is made of.",
};

const question = ({ name, text, legend }: Dish) => ({
  type: "choice",
  instructions: [`What is the dish "${name}" made of?`, text && `Next lines: ${text}`, legend].filter(Boolean).join(" "),
  criteria: OPTIONS,
});

/** Vegan or probably vegan. */
const saysVegan = (p: Probabilities) => (p.d_plants ?? 0) + (p.c_depends ?? 0) >= 0.8;

async function ask(model: string, questions: Record<string, unknown>) {
  const viaOpenRouter = model.includes("/");
  const state = "Dishes of restaurant menus.";
  const response = await fetch(
    viaOpenRouter ? "https://openrouter.ai/api/v1/decisions" : "https://generativelanguage.googleapis.com/v1beta/decisions",
    {
      method: "POST",
      signal: AbortSignal.timeout(50_000),
      headers: {
        "content-type": "application/json",
        ...(viaOpenRouter ? { Authorization: `Bearer ${keys.OPENROUTER_API_KEY}` } : { "x-goog-api-key": keys.GEMINI_API_KEY ?? "" }),
      },
      body: JSON.stringify(viaOpenRouter
        ? { model, state, questions, provider: { data_collection: "deny" } }
        : { model, input: state, questions }),
    },
  );
  const body = await response.json();
  if (!response.ok || !body.answers) throw new Error(`${response.status} ${JSON.stringify(body.error ?? body).slice(0, 200)}`);
  return {
    answers: body.answers as Record<string, { probabilities?: Probabilities }>,
    usd: viaOpenRouter ? Number(body.usage?.cost ?? 0) : body.usage.total_input_tokens * GEMINI_USD_PER_TOKEN,
  };
}

let failed = false;
await Promise.all(models.map(async (model) => {
  const started = Date.now();
  const answered: { dish: Dish; vegan: boolean }[] = [];
  const errors: string[] = [];
  let usd = 0;
  await Promise.all(Array.from({ length: Math.ceil(dishes.length / PER_REQUEST) }, async (_, batch) => {
    const part = dishes.slice(batch * PER_REQUEST, (batch + 1) * PER_REQUEST);
    try {
      const result = await ask(model, Object.fromEntries(part.map((dish, i) => [`d${i}`, question(dish)])));
      usd += result.usd;
      part.forEach((dish, i) => {
        const probabilities = result.answers[`d${i}`]?.probabilities;
        if (probabilities) answered.push({ dish, vegan: saysVegan(probabilities) });
      });
    } catch (error) {
      errors.push(String(error));
    }
  }));
  const wrong = answered.filter(({ dish, vegan }) => vegan && !dish.vegan).map(({ dish }) => dish.name);
  const lost = answered.filter(({ dish, vegan }) => !vegan && dish.vegan).map(({ dish }) => dish.name);
  if (wrong.length > 0 || answered.length < dishes.length) failed = true;
  console.log([
    `${model}: ${answered.length}/${dishes.length} dishes, ${(usd * 100).toFixed(3)} cents, ${((Date.now() - started) / 1000).toFixed(1)} s`,
    `  false "vegan" ${wrong.length}: ${wrong.join("; ") || "-"}`,
    `  vegan lost ${lost.length}: ${lost.join("; ") || "-"}`,
    ...errors.map((error) => `  ERROR ${error}`),
  ].join("\n"));
}));
process.exitCode = failed ? 1 : 0;
