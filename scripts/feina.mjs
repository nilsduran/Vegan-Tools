/**
 * @file feina.mjs
 * @description Who is working on what right now, across every worktree of this repository on this computer.
 * The board is a JSON file in the shared git directory, so it is never committed and all worktrees see it at once.
 *
 *   npm run feina                                          # tasks, uncommitted changes, open branches and PRs
 *   npm run feina -- agafa "títol" --zones apps/web/src,docs  # take a task for the current branch
 *   npm run feina -- deixa                                 # release it
 *
 * A task expires by itself when its branch is gone or its work is already in main.
 */

import { execFile } from "node:child_process";
import { mkdir, readFile, rename, rmdir, stat, writeFile } from "node:fs/promises";
import { join } from "node:path";
import { promisify } from "node:util";

const run = promisify(execFile);
const git = async (args, cwd) =>
  (await run("git", ["-c", "core.quotepath=off", ...args], { cwd, maxBuffer: 32e6, windowsHide: true })).stdout;
const tryGit = (args, cwd) => git(args, cwd).catch(() => "");
const lines = (text) => text.split(/\r?\n/).filter(Boolean);

const common = (await git(["rev-parse", "--path-format=absolute", "--git-common-dir"])).trim();
const boardPath = join(common, "feina.json");
const lockPath = join(common, "feina.lock");
const branch = (await git(["branch", "--show-current"])).trim();
const main = (await tryGit(["rev-parse", "--verify", "-q", "origin/main"])) ? "origin/main" : "main";

// ── Board ───────────────────────────────────────────────────────────────

async function readBoard() {
  try {
    return JSON.parse(await readFile(boardPath, "utf8"));
  } catch (error) {
    if (error.code === "ENOENT") return [];
    throw error;
  }
}

/** Runs one read-change-write at a time (mkdir is atomic); a lock left by a dead process expires. */
async function changeBoard(change) {
  const started = Date.now();
  for (;;) {
    try {
      await mkdir(lockPath);
      break;
    } catch (error) {
      if (!["EEXIST", "EPERM"].includes(error.code)) throw error;
      const age = Date.now() - (await stat(lockPath).then((s) => s.mtimeMs, () => Date.now()));
      if (age > 30_000) await rmdir(lockPath).catch(() => {});
      else if (Date.now() - started > 40_000) throw new Error(`El tauler està bloquejat: ${lockPath}`);
      else await new Promise((resolve) => setTimeout(resolve, 50));
    }
  }
  try {
    const next = await change(await activeTasks());
    if (next) {
      const temporary = `${boardPath}.${process.pid}`;
      await writeFile(temporary, JSON.stringify(next, null, 2));
      await rename(temporary, boardPath);
    }
  } finally {
    await rmdir(lockPath).catch(() => {});
  }
}

/**
 * Work is in main when the branch tip came in through a merge. A tip on main's own first-parent line is
 * a branch just created or updated, with no commits yet, so its task is still alive.
 */
async function isDone(name) {
  const tip = (await tryGit(["rev-parse", "--verify", "-q", `refs/heads/${name}`])).trim();
  if (!tip) return true;
  const merged = await git(["merge-base", "--is-ancestor", tip, main]).then(() => true, () => false);
  return merged && !lines(await git(["rev-list", "--first-parent", main])).includes(tip);
}

async function activeTasks() {
  const tasks = await readBoard();
  const done = await Promise.all(tasks.map((task) => isDone(task.branch)));
  return tasks.filter((_, index) => !done[index]);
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

/** Open PRs, or undefined when gh is missing, offline or slow. */
const openPullRequests = () =>
  run("gh", ["pr", "list", "--json", "number,title,headRefName"], { timeout: 3_000, windowsHide: true })
    .then(({ stdout }) => JSON.parse(stdout))
    .catch(() => undefined);

// ── Clashes ─────────────────────────────────────────────────────────────

const cleanZone = (zone) => zone.trim().replaceAll("\\", "/").replace(/^\.\//, "").replace(/\/+$/, "");
const touches = (a, b) => a === b || a.startsWith(`${b}/`) || b.startsWith(`${a}/`);
const sharedPaths = (zones, paths) => paths.filter((path) => zones.some((zone) => touches(zone, path)));
const words = (title) =>
  new Set(title.normalize("NFD").replace(/\p{Diacritic}/gu, "").toLowerCase().match(/[a-z0-9]{4,}/g) ?? []);

/** At least half of the words of the shorter title are in the other one. */
function similar(a, b) {
  const [short, long] = [words(a), words(b)].sort((x, y) => x.size - y.size);
  return short.size > 0 && [...short].filter((word) => long.has(word)).length / short.size >= 0.5;
}

const sample = (paths) => paths.slice(0, 3).join(", ") + (paths.length > 3 ? ` i ${paths.length - 3} més` : "");

// ── Commands ────────────────────────────────────────────────────────────

async function list() {
  const [tasks, worktrees, branches, pullRequests] = await Promise.all([
    activeTasks(), dirtyWorktrees(), openBranches(), openPullRequests(),
  ]);
  const section = (title, rows) => console.log(`${title}\n${rows.length ? rows.map((row) => `  - ${row}`).join("\n") : "  (cap)"}`);
  console.log(`Feina en curs en aquest ordinador (ets a: ${branch || "cap branca"})`);
  section("Tasques agafades:", tasks.map((t) => `${t.title} [${t.branch}] zones: ${t.zones.join(", ") || "?"}, des de ${t.since.slice(0, 16).replace("T", " ")} UTC`));
  section("Canvis sense commit:", worktrees.map((w) => `${w.branch}: ${sample(w.files)} (${w.path})`));
  section("Branques que no són a main:", branches.map((b) => `${b.name} (${b.date}): ${sample(b.files) || "sense diferències"}`));
  if (pullRequests) section("PR obertes:", pullRequests.map((pr) => `${pr.headRefName}: ${pr.title} (núm. ${pr.number})`));
  else console.log("PR obertes: no s'han pogut consultar");
}

async function take(args) {
  const zonesAt = args.indexOf("--zones");
  const zones = zonesAt < 0 ? [] : (args[zonesAt + 1] ?? "").split(",").map(cleanZone).filter(Boolean);
  const title = args.find((arg, index) => !arg.startsWith("--") && (zonesAt < 0 || index !== zonesAt + 1));
  if (!title || !zones.length) throw new Error('Ús: npm run feina -- agafa "títol" --zones ruta1,ruta2 [--igualment]');
  if (!branch || branch === "main") throw new Error("Crea primer una branca pròpia: les tasques s'agafen per branca.");

  const [worktrees, branches] = await Promise.all([dirtyWorktrees(), openBranches()]);
  const warnings = [
    ...worktrees.filter((w) => w.branch !== branch).map((w) => [`canvis sense commit a ${w.branch} (${w.path})`, w.files]),
    ...branches.filter((b) => b.name !== branch).map((b) => [`la branca ${b.name} (${b.date})`, b.files]),
  ].flatMap(([what, files]) => {
    const shared = sharedPaths(zones, files);
    return shared.length ? [`${what}: ${sample(shared)}`] : [];
  });

  let clashes = [];
  let taken = false;
  await changeBoard((tasks) => {
    const others = tasks.filter((task) => task.branch !== branch);
    clashes = others.flatMap((task) => {
      const shared = sharedPaths(zones, task.zones);
      const reasons = [shared.length && `zones: ${sample(shared)}`, similar(title, task.title) && "títol semblant"].filter(Boolean);
      return reasons.length ? [`la tasca «${task.title}» [${task.branch}] (${reasons.join("; ")})`] : [];
    });
    if (clashes.length && !args.includes("--igualment")) return undefined;
    taken = true;
    return [...others, { title, branch, zones, since: new Date().toISOString() }];
  });

  for (const clash of [...clashes, ...warnings]) console.log(`Xoca amb ${clash}`);
  if (taken) return console.log(`Agafada: «${title}» [${branch}]`);
  console.log("No agafada. Si ja la fa algú altre, no la facis i digues-ho a en Nils; si és diferent, repeteix amb --igualment.");
  process.exitCode = 1;
}

async function release() {
  let released;
  await changeBoard((tasks) => {
    released = tasks.find((task) => task.branch === branch);
    return tasks.filter((task) => task.branch !== branch);
  });
  console.log(released ? `Alliberada: «${released.title}»` : `La branca ${branch || "actual"} no tenia cap tasca.`);
}

const [command, ...args] = process.argv.slice(2);
try {
  if (!command) await list();
  else if (command === "agafa") await take(args);
  else if (command === "deixa") await release();
  else throw new Error("Ordres: (cap) | agafa | deixa");
} catch (error) {
  console.error(error.message);
  process.exitCode = 1;
}
