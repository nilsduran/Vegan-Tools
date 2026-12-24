import { execFile, execFileSync } from "node:child_process";
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from "node:fs";
import { createServer } from "node:http";
import type { AddressInfo } from "node:net";
import { tmpdir } from "node:os";
import { join, resolve } from "node:path";
import { afterAll, afterEach, beforeAll, beforeEach, expect, it } from "vitest";

const script = resolve(import.meta.dirname, "../feina.mjs");
let repo: string;

const git = (...args: string[]) =>
  execFileSync("git", ["-c", "user.name=t", "-c", "user.email=t@example.test", "-c", "commit.gpgsign=false", ...args], { cwd: repo, stdio: "pipe" }).toString();
const feina = (cwd: string, ...args: string[]) =>
  new Promise<{ code: number; out: string }>((done) => {
    execFile(process.execPath, [script, ...args], { cwd, env: { ...process.env, 
      FEINA_GH: JSON.stringify([process.execPath, join(repo, "gh.mjs")]),
      FEINA_API: `http://127.0.0.1:${(server.address() as AddressInfo).port}` } }, (error, stdout, stderr) =>
      done({ code: error ? Number(error.code) : 0, out: stdout + stderr }));
  });
const worktree = (name: string) => {
  git("worktree", "add", "-q", "-b", name, join(repo, ".wt", name), "main");
  return join(repo, ".wt", name);
};
/** GitHub's list of open items: issue 41 is free, 47 is taken, 50 is closed (not in the list) and 39 is a PR. */
const item = (number: number, title: string, ...labels: string[]) => ({ number, title, labels: labels.map((name) => ({ name })) });
const OPEN = [item(41, "Lliure", "ara"), item(47, "Agafada", "ara", "en curs"), { ...item(39, "Una PR"), pull_request: {} }];
const server = createServer((request, response) => {
  response.statusCode = request.url?.startsWith("/repos/a/b/issues?") ? 200 : 404;
  response.end(JSON.stringify(OPEN));
});
/** A stand-in for gh that writes down every label change. */
const FAKE_GH = `import { appendFileSync } from "node:fs";
appendFileSync(import.meta.dirname + "/edits.txt", process.argv.slice(4).join(" ") + "\\n");`;
const edits = () => readFileSync(join(repo, "edits.txt"), "utf8").trim().split("\n");

beforeAll(() => new Promise<void>((done) => { server.listen(0, "127.0.0.1", done); }));
afterAll(() => { server.close(); });
beforeEach(() => {
  repo = mkdtempSync(join(tmpdir(), "feina-"));
  git("init", "-q", "-b", "main");
  git("remote", "add", "origin", "https://github.com/a/b.git");
  git("init", "-q", "--bare", "-b", "main", ".remote");
  git("config", `url.${join(repo, ".remote").replaceAll("\\", "/")}.insteadOf`, "https://github.com/a/b.git");
  writeFileSync(join(repo, ".gitignore"), ".wt/\n.remote/\ngh.mjs\nedits.txt\n");
  writeFileSync(join(repo, "gh.mjs"), FAKE_GH);
  writeFileSync(join(repo, "edits.txt"), "");
  git("add", ".");
  git("commit", "-q", "-m", "start");
});
afterEach(() => rmSync(repo, { recursive: true, force: true, maxRetries: 5, retryDelay: 100 }));

it("takes a free issue for the branch with its number, and releases it", async () => {
  const path = worktree("fix/41-lliure");
  expect((await feina(path, "agafa", "41")).out).toContain("Agafada: #41 «Lliure» [fix/41-lliure]");
  expect((await feina(path, "deixa")).code).toBe(0);
  expect(edits()).toEqual(["41 --add-label en curs", "41 --remove-label en curs"]);
}, 60_000);

it("refuses an issue that is taken, closed, in another branch or not in the branch name", async () => {
  const [other, taken, closed] = [worktree("feature/41-altra"), worktree("fix/47-agafada"), worktree("fix/50-tancada")];
  worktree("fix/41-lliure");
  const clash = await feina(other, "agafa", "41");
  expect(clash.code).toBe(1);
  expect(clash.out).toContain("la branca fix/41-lliure ja porta aquest número");
  expect((await feina(taken, "agafa", "47")).out).toContain("ja porta l'etiqueta «en curs»");
  expect((await feina(closed, "agafa", "50")).out).toContain("no hi ha cap issue oberta amb aquest número");
  expect((await feina(other, "agafa", "47")).out).toContain("fix/47-nom-curt");
  expect(edits()).toEqual([""]);
  expect((await feina(other, "agafa", "41", "--igualment")).code).toBe(0);
}, 60_000);

it("lists taken and free issues, and the files another branch also touches", async () => {
  const [a, b] = [worktree("fix/47-agafada"), worktree("b")];
  writeFileSync(join(a, "mapa.ts"), "x");
  git("-C", a, "add", ".");
  git("-C", a, "commit", "-q", "-m", "a");
  writeFileSync(join(b, "mapa.ts"), "y");
  const { out } = await feina(b);
  expect(out).toMatch(/ja agafades:\n {2}- #47 Agafada \[fix\/47-agafada\]\nIssues «ara», lliures:\n {2}- #41 Lliure\nPR obertes:\n {2}- #39 Una PR\n/);
  expect(out).toMatch(/també toca una altra branca:\n {2}- fix\/47-agafada: mapa\.ts/);
}, 60_000);

it("warns when more than four tasks are open: branches with work, and taken issues without one", async () => {
  const branch = (name: string) => git("branch", name, git("commit-tree", "HEAD^{tree}", "-p", "HEAD", "-m", name).trim());
  ["fix/a", "fix/b", "fix/c", "dependabot/npm/d"].forEach(branch);
  expect((await feina(repo)).out).not.toContain("feines obertes");
  branch("fix/47-agafada");
  expect((await feina(repo)).out).not.toContain("feines obertes");
  branch("fix/e");
  expect((await feina(repo)).out).toContain("Hi ha 5 feines obertes, i el màxim recomanat és 4");
}, 60_000);

it("brings a clean main up to date, and says what to read again", async () => {
  const other = worktree("b");
  writeFileSync(join(other, "AGENTS.md"), "new rules");
  writeFileSync(join(other, "package-lock.json"), "{}");
  git("-C", other, "add", ".");
  git("-C", other, "commit", "-q", "-m", "rules");
  git("push", "-q", "origin", "b:main");

  const behind = worktree("fix/41-lliure");
  expect((await feina(behind, "agafa", "41")).out).toContain("li falten 1 commits d'origin/main");

  writeFileSync(join(repo, ".gitignore"), "edited");
  expect((await feina(repo)).out).toContain("no s'ha actualitzat");
  expect(readFileSync(join(repo, ".gitignore"), "utf8")).toBe("edited");
  git("checkout", "-q", "--", ".gitignore");

  const { out } = await feina(repo);
  expect(out).toContain("main actualitzada: 1 commits nous");
  expect(out).toContain("abans de començar: AGENTS.md");
  expect(out).toContain("npm ci");
  expect(readFileSync(join(repo, "AGENTS.md"), "utf8")).toBe("new rules");
}, 60_000);
