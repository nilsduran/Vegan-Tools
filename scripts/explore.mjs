/**
 * @file explore.mjs
 * @description `npm run explore`: runs the exploratory scenarios (see docs/exploratory.md).
 *
 *   npm run explore -- --list                 which scenarios exist, and their areas
 *   npm run explore -- --area menus           only the scenarios that touch "menus"
 *   npm run explore -- discover               only scenarios whose name contains "discover"
 *   npm run explore -- --pace slow --step     slower, or every step waits for the "Següent" button
 *   npm run explore -- --live                 real providers (Gemini, Geoapify…): spends quota, still stores nothing
 *   npm run explore -- --mobile | --desktop   one profile (default: both)
 *   npm run explore -- --unattended           headless, no human: smoke-tests the scenarios themselves
 */

import { spawn } from "node:child_process";

const args = process.argv.slice(2);
const flag = (name) => args.includes(`--${name}`);
const option = (name) => {
  const index = args.indexOf(`--${name}`);
  return index === -1 ? undefined : args[index + 1];
};

if (flag("list")) {
  // Playwright's own list does not show the areas, which is what you choose by.
  const { readdirSync, readFileSync } = await import("node:fs");
  for (const file of readdirSync("exploratory").filter((name) => name.endsWith(".scenario.ts"))) {
    const source = readFileSync(`exploratory/${file}`, "utf8");
    const title = source.match(/title: "([^"]+)"/)?.[1] ?? file;
    const areas = source.match(/areas: \[([^\]]*)\]/)?.[1].replace(/"/g, "") ?? "";
    console.log(`${file.replace(".scenario.ts", "").padEnd(24)} ${title}\n${" ".repeat(24)} àrees: ${areas}`);
  }
  process.exit(0);
}

const env = { ...process.env };
if (flag("live")) env.EXPLORE_LIVE = "1";
if (flag("unattended")) env.EXPLORE_UNATTENDED = "1";
if (flag("step")) env.EXPLORE_STEP = "1";
if (option("pace")) env.EXPLORE_PACE = option("pace");
if (option("query")) env.EXPLORE_QUERY = option("query");

const valued = new Set(["--area", "--pace", "--query"]);
const names = args.filter((arg, index) => !arg.startsWith("--") && !valued.has(args[index - 1]));

const playwright = ["playwright", "test", "-c", "exploratory/playwright.config.ts"];
if (flag("list")) playwright.push("--list");
if (option("area")) playwright.push("--grep", `@${option("area")}`);
if (flag("mobile") && !flag("desktop")) playwright.push("--project=mobile");
if (flag("desktop") && !flag("mobile")) playwright.push("--project=desktop");
playwright.push(...names);

const child = spawn("npx", playwright, { stdio: "inherit", env, shell: true });
child.on("exit", (code) => process.exit(code ?? 1));
