import { execFile, execFileSync } from "node:child_process";
import { existsSync, mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterEach, beforeEach, expect, it } from "vitest";

const script = resolve(import.meta.dirname, "../feina.mjs");
let repo: string;

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "pipe" }).toString();
const feina = (cwd: string, ...args: string[]) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, [script, ...args], { cwd }, (error, stdout, stderr) =>
      done({ code: error ? Number(error.code) : 0, out: stdout + stderr }));
  });
const worktree = (name: string) => {
  git("worktree", "add", "-q", "-b", name, join(repo, ".wt", name), "main");
  return join(repo, ".wt", name);
};
const board = () => JSON.parse(readFileSync(join(repo, ".git/feina.json"), "utf8")) as Array<{ branch: string }>;

beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "feina-"));
  git("init", "-q", "-b", "main");
  writeFileSync(join(repo, ".gitignore"), ".wt/\n");
  git("add", ".");
  git("commit", "-q", "-m", "start");
});
afterEach(() => rmSync(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

it("refuses a task whose zones or title clash with another one, and says which", async () => {
  const [a, b] = [worktree("a"), worktree("b")];
  expect((await feina(a, "agafa", "Límits de peticions", "--zones", "apps/api/src/routes")).code).toBe(0);

  const zones = await feina(b, "agafa", "Una altra cosa", "--zones", "apps/api/src/routes/location.ts");
  expect(zones.code).toBe(1);
  expect(zones.out).toContain("«Límits de peticions» [a]");
  const title = await feina(b, "agafa", "Arreglar limits peticions", "--zones", "docs");
  expect(title.out).toContain("títol semblant");
  expect((await feina(b, "agafa", "Altres rutes", "--zones", "apps/api/src/routes-extra")).code).toBe(0);
}, 60_000);

it("warns about uncommitted changes in another worktree", async () => {
  const [a, b] = [worktree("a"), worktree("b")];
  writeFileSync(join(a, "mapa.ts"), "x");
  const result = await feina(b, "agafa", "Mapa", "--zones", "mapa.ts");
  expect(result.code).toBe(0);
  expect(result.out).toMatch(/Xoca amb canvis sense commit a a .*mapa\.ts/);
}, 60_000);

it("keeps a task on a new branch, and drops it once merged or when the branch is gone", async () => {
  const [a, b] = [worktree("a"), worktree("b")];
  await feina(a, "agafa", "Primera", "--zones", "a.ts");
  await feina(b, "agafa", "Segona", "--zones", "b.ts");
  expect((await feina(repo)).out).toMatch(/Primera[\s\S]*Segona/);

  writeFileSync(join(a, "a.ts"), "x");
  git("-C", a, "add", ".");
  git("-C", a, "commit", "-q", "-m", "a");
  expect((await feina(repo)).out).toContain("Primera");
  git("merge", "-q", "--no-ff", "-m", "merge", "a");
  git("worktree", "remove", "--force", b);
  git("branch", "-D", "b");
  const { out } = await feina(repo);
  expect(out).not.toContain("Primera");
  expect(out).not.toContain("Segona");
}, 60_000);

it("keeps every task when several are taken at once, and lets one be released", async () => {
  const names = ["un", "dos", "tres", "quatre"];
  const paths = names.map(worktree);
  await Promise.all(paths.map((path, i) => feina(path, "agafa", `Tasca${names[i]}`, "--zones", `${names[i]}.ts`)));
  expect(board().map((task) => task.branch).sort()).toEqual([...names].sort());
  expect(existsSync(join(repo, ".git/feina.lock"))).toBe(false);
  await feina(paths[0]!, "deixa");
  expect(board()).toHaveLength(3);
}, 60_000);
