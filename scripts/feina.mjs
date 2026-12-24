/**
 * @file feina.mjs
 * @description Who is working on what right now. The tasks are the GitHub issues; a task is taken by the branch that
 * has its number (`fix/41-short-name`), and the files each branch touches come from git. Nothing is stored here.
 *
 * It runs at the start of every session, so it also fetches, and brings a clean checkout of main up to date.
 *
 *   npm run feina                # issues, uncommitted changes, open branches and PRs
 *   npm run feina -- agafa 41    # take issue 41 for the current branch, and label it «en curs»
 *   npm run feina -- deixa       # release it
 */

import { execFile } from "node:child_process";
import { promisify } from "node:util";

const run = promisify(execFile);
const git = async (args, cwd) =>
  (await run("git", ["-c", "core.quotepath=off", ...args], { cwd, maxBuffer: 32e6, windowsHide: true })).stdout;
const tryGit = (args, cwd) => git(args, cwd).catch(() => "");
const lines = (text) => text.split(/\r?\n/).filter(Boolean);

/** Open issues and PRs, or undefined when offline. No key needed: the repository is public, and gh takes seconds to start. */
async function openItems() {
  const repository = (await tryGit(["config", "remote.origin.url"])).match(/github\.com[/:](.+?)(\.git)?\s*$/)?.[1];
  const items = [];
  try {
    for (let page = 1; items.length === (page - 1) * 100; page += 1) {
      const url = `${process.env.FEINA_API ?? "https://api.github.com"}/repos/${repository}/issues?per_page=100&page=${page}`;
      const response = await fetch(url, { signal: AbortSignal.timeout(8_000) });
      if (!response.ok) return undefined;
      items.push(...(await response.json()));
    }
    return items;
  } catch {
    return undefined;
  }
}

/** Only for changing labels. Tests replace gh with a script of their own. */
const [ghCommand, ...ghPrefix] = JSON.parse(process.env.FEINA_GH ?? '["gh"]');
const label = (number, change) =>
  run(ghCommand, [...ghPrefix, "issue", "edit", String(number), change, IN_PROGRESS], { timeout: 60_000, windowsHide: true });

const branch = (await git(["branch", "--show-current"])).trim();
let main = (await tryGit(["rev-parse", "--verify", "-q", "origin/main"])) ? "origin/main" : "main";

const IN_PROGRESS = "en curs";
/** A warning, not a lock: see AGENTS.md §4.1. */
const MAX_OPEN = 4;
const issueOf = (name) => Number(name.match(/^[^/]+\/(\d+)-/)?.[1]) || undefined;
const hasLabel = (issue, name) => issue.labels.some((item) => item.name === name);

// ── Up to date with GitHub ──────────────────────────────────────────────

/** Fetches, and says how far this checkout is from main. Only a clean checkout of main is moved, and only forwards. */
async function catchUp() {
  const env = { ...process.env, GIT_TERMINAL_PROMPT: "0", GCM_INTERACTIVE: "never" };
  const fetched = await run("git", ["fetch", "-q", "--prune", "origin"], { env, timeout: 10_000, windowsHide: true }).then(() => true, () => false);
  if (!fetched) console.log("No s'ha pogut consultar GitHub: main i les branques poden ser antigues.");
  if (!(await tryGit(["rev-parse", "--verify", "-q", "origin/main"]))) return;
  main = "origin/main";

  const behind = Number(await git(["rev-list", "--count", `HEAD..${main}`]));
  if (!behind) return;
  if (branch !== "main") return console.log(`A aquesta branca li falten ${behind} commits d'${main}. Integra'ls abans de continuar: git merge ${main}`);
  const before = (await git(["rev-parse", "HEAD"])).trim();
  const clean = !(await git(["status", "--porcelain", "-uno"]));
  if (!clean || !(await git(["merge", "-q", "--ff-only", main]).then(() => true, () => false))) {
    return console.log(`Aquesta carpeta va ${behind} commits endarrerida i no s'ha actualitzat, perquè hi ha canvis propis. Digues-ho a en Nils.`);
  }
  console.log(`main actualitzada: ${behind} commits nous.`);
  const changed = lines(await git(["diff", "--name-only", before, "HEAD"]));
  const rules = changed.filter((file) => file === "AGENTS.md" || file.startsWith(".claude/skills/"));
  if (rules.length) console.log(`Han canviat les instruccions. Torna-les a llegir abans de començar: ${rules.join(", ")}`);
  if (changed.includes("package-lock.json")) console.log("Han canviat les dependències: cal «npm ci», quan no hi hagi cap servidor ni prova en marxa.");
}

// ── What git knows ──────────────────────────────────────────────────────

/** Worktrees with uncommitted changes. */
async function dirtyWorktrees() {
  const blocks = (await git(["worktree", "list", "--porcelain"])).split(/\r?\n\r?\n/).filter(Boolean);
  const found = await Promise.all(
    blocks.map(async (block) => {
      const path = block.match(/^worktree (.*)$/m)[1];
      const name = block.match(/^branch refs\/heads\/(.*)$/m)?.[1] ?? "(sense branca)";
      const files = lines(await tryGit(["status", "--porcelain", "-uall"], path)).map((line) => line.slice(3).split(" -> ").pop());
      return { path, branch: name, files };
    }),
  );
  return found.filter((worktree) => worktree.files.length);
}

/** Local and remote branches with work that is not in main. */
async function openBranches() {
  const refs = lines(
    await git(["for-each-ref", "--no-merged", main, "--format=%(refname)|%(objectname)|%(committerdate:short)", "refs/heads", "refs/remotes/origin"]),
  ).map((line) => line.split("|"));
  const seen = new Set();
  const branches = refs.flatMap(([ref, sha, date]) => {
    const name = ref.replace(/^refs\/(heads|remotes\/origin)\//, "");
    if (["main", "HEAD"].includes(name) || seen.has(`${name} ${sha}`)) return [];
    seen.add(`${name} ${sha}`);
    return [{ ref, name, date }];
  });
  return Promise.all(
    branches.map(async (item) => ({ ...item, files: lines(await tryGit(["diff", "--name-only", `${main}...${item.ref}`])) })),
  );
}

/** Every branch that has this issue's number; a branch with no commits yet also counts. */
async function branchesOf(number) {
  const refs = lines(await git(["for-each-ref", "--format=%(refname)", "refs/heads", "refs/remotes/origin"]));
  const names = [...new Set(refs.map((ref) => ref.replace(/^refs\/(heads|remotes\/origin)\//, "")))];
  return names.filter((name) => issueOf(name) === number);
}

const sample = (paths) => paths.slice(0, 3).join(", ") + (paths.length > 3 ? ` i ${paths.length - 3} més` : "");

// ── Commands ────────────────────────────────────────────────────────────

async function list() {
  const [items, worktrees, branches] = await Promise.all([openItems(), dirtyWorktrees(), catchUp().then(openBranches)]);
  const section = (title, rows) => console.log(`${title}\n${rows.length ? rows.map((row) => `  - ${row}`).join("\n") : "  (cap)"}`);
  console.log(`Feina en curs (ets a: ${branch || "cap branca"})`);
  const row = (item) => `#${item.number} ${item.title}`;
  const issues = (items ?? []).filter((item) => !item.pull_request);

  const names = new Set(branches.map((b) => b.name).filter((name) => !name.startsWith("dependabot/")));
  const numbers = new Set([...names].map(issueOf));
  const open = names.size + issues.filter((issue) => hasLabel(issue, IN_PROGRESS) && !numbers.has(issue.number)).length;
  if (open > MAX_OPEN) {
    console.log(`Hi ha ${open} feines obertes, i el màxim recomanat és ${MAX_OPEN}. Abans de començar-ne una altra, mira quina es pot tancar (skill organitzar).`);
  }

  if (items) {
    section("Issues en curs, ja agafades:", await Promise.all(
      issues.filter((issue) => hasLabel(issue, IN_PROGRESS)).map(async (issue) => `${row(issue)} [${(await branchesOf(issue.number)).join(", ") || "cap branca amb el número"}]`),
    ));
    section("Issues «ara», lliures:", issues.filter((issue) => hasLabel(issue, "ara") && !hasLabel(issue, IN_PROGRESS)).map(row));
    section("PR obertes:", items.filter((item) => item.pull_request).map(row));
  } else console.log("Issues i PR: no s'han pogut consultar");
  section("Canvis sense commit:", worktrees.map((w) => `${w.branch}: ${sample(w.files)} (${w.path})`));
  section("Branques que no són a main:", branches.map((b) => `${b.name} (${b.date}): ${sample(b.files) || "sense diferències"}`));

  const touched = [...worktrees, ...branches.map((b) => ({ branch: b.name, files: b.files }))];
  const mine = new Set(touched.filter((item) => item.branch === branch).flatMap((item) => item.files));
  const shared = new Map();
  for (const item of touched.filter((other) => other.branch !== branch)) {
    const files = item.files.filter((file) => mine.has(file));
    if (files.length) shared.set(item.branch, new Set([...(shared.get(item.branch) ?? []), ...files]));
  }
  if (shared.size) section("Fitxers teus que també toca una altra branca:", [...shared].map(([name, files]) => `${name}: ${sample([...files])}`));
}

async function take(args) {
  const number = Number(args.find((arg) => /^#?\d+$/.test(arg))?.replace("#", ""));
  if (!number) throw new Error("Ús: npm run feina -- agafa <número d'issue> [--igualment]");
  if (issueOf(branch) !== number) {
    throw new Error(`La branca ha de portar el número de la issue, per exemple fix/${number}-nom-curt (ets a: ${branch || "cap branca"}).`);
  }
  const [items] = await Promise.all([openItems(), catchUp()]);
  const issue = items?.find((item) => item.number === number && !item.pull_request);
  const reasons = (await branchesOf(number)).filter((name) => name !== branch).map((name) => `la branca ${name} ja porta aquest número`);
  if (items && !issue) reasons.push("no hi ha cap issue oberta amb aquest número");
  if (issue && hasLabel(issue, IN_PROGRESS)) reasons.push(`la issue ja porta l'etiqueta «${IN_PROGRESS}»`);
  if (reasons.length && !args.includes("--igualment")) {
    for (const reason of reasons) console.log(`Xoca: ${reason}`);
    console.log("No agafada. Si ja la fa algú altre, no la facis i digues-ho a en Nils; si és teva, repeteix amb --igualment.");
    process.exitCode = 1;
    return;
  }
  const labelled = await label(number, "--add-label").then(() => true, () => false);
  console.log(`Agafada: #${number}${issue ? ` «${issue.title}»` : ""} [${branch}]`);
  if (!labelled) console.log(`No s'ha pogut posar l'etiqueta «${IN_PROGRESS}» a GitHub: posa-la quan hi hagi connexió.`);
}

async function release() {
  const number = issueOf(branch);
  if (!number) return console.log(`La branca ${branch || "actual"} no porta cap número d'issue.`);
  await label(number, "--remove-label");
  console.log(`Alliberada: #${number}`);
}

const [command, ...args] = process.argv.slice(2);
try {
  if (!command) await list();
  else if (command === "agafa") await take(args);
  else if (command === "deixa") await release();
  else throw new Error("Ordres: (cap) | agafa <número> | deixa");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
