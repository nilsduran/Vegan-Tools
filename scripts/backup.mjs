/**
 * @file backup.mjs
 * @description Backs up the production data (tables, accounts and Storage files) and restores it. Instructions, in
 * Catalan: docs/backup.md. The copy has personal data: it goes outside the repository and must not be shared.
 *
 *   npm run backup                                       # new copy in ~/VeganTools-copies
 *   npm run backup -- D:\copies                          # somewhere else
 *   node scripts/backup.mjs restaura <còpia>             # only shows what would change
 *   node scripts/backup.mjs restaura <còpia> --taules venues,venue_events --aplica
 *   node scripts/backup.mjs restaura <còpia> --projecte https://<nou>.supabase.co --amb-comptes --aplica
 *
 * Restoring has no npm command on purpose: in PowerShell, npm keeps the options for itself and the script never sees them.
 * The secret key comes from SUPABASE_SECRET_KEY (.env) or is asked for, without showing or saving it.
 */

import { existsSync } from "node:fs";
import { homedir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { createInterface } from "node:readline/promises";
import { Writable } from "node:stream";
import { parseArgs } from "node:util";
import { backup, compare, deleteOldCopies, FILES, readCopy, restore, TABLES } from "./support/backup/copy.mjs";
import { embeddedProject } from "./support/backup/embedded-project.mjs";
import { supabaseProject } from "./support/backup/supabase-project.mjs";

const PRODUCTION = "https://ictqmbgzaxmixhkazdce.supabase.co";
const DEFAULT_PARENT = join(homedir(), "VeganTools-copies");

async function ask(question, { hidden = false } = {}) {
  process.stdout.write(question);
  const output = hidden ? new Writable({ write: (_chunk, _encoding, done) => done() }) : process.stdout;
  const prompt = createInterface({ input: process.stdin, output, terminal: hidden });
  try {
    return (await prompt.question("")).trim();
  } finally {
    prompt.close();
    if (hidden) process.stdout.write("\n");
  }
}

/** With --projecte the key is always asked for, so the production key in .env is never sent to another project. */
async function openProject(otherUrl) {
  const url = new URL(otherUrl ?? (process.env.SUPABASE_URL?.trim() || PRODUCTION)).origin;
  console.log(`Projecte: ${url}`);
  const key = (!otherUrl && process.env.SUPABASE_SECRET_KEY?.trim()) || (await ask("Clau secreta (sb_secret_…; no es veurà ni es desarà): ", { hidden: true }));
  if (!key) throw new Error("Cal la clau secreta: tauler de Supabase → Project Settings → API Keys → Secret keys.");
  return supabaseProject(url, key);
}

function outsideGit(parent) {
  for (let folder = parent; ; folder = dirname(folder)) {
    if (existsSync(join(folder, ".git"))) throw new Error(`${parent} és dins d'un repositori de Git (${folder}), i la còpia té dades personals. Tria una carpeta de fora.`);
    if (folder === dirname(folder)) return parent;
  }
}

async function makeCopy(project, parent, suffix) {
  console.log("Copiant…");
  const { folder, manifest, problems } = await backup(project, parent, { proveIn: embeddedProject, suffix });
  if (problems.length) {
    throw new Error(`LA CÒPIA NO ÉS COMPLETA i no serveix per restaurar:\n- ${problems.join("\n- ")}\nCarpeta: ${folder}`);
  }
  for (const [name, count] of Object.entries(manifest.tables)) console.log(`  ${String(count).padStart(7)}  ${name}`);
  console.log(`  ${String(manifest.accounts).padStart(7)}  comptes (sense contrasenyes)`);
  console.log(`  ${String(manifest.files.length).padStart(7)}  ${FILES}`);
  console.log(`\nCòpia completa, i provada: s'ha restaurat sencera en una base de dades buida d'aquest ordinador.\n${folder}`);
  console.log("Té dades personals (correus, visites): no la pugis a GitHub ni la comparteixis.");
  return folder;
}

function showPlan({ accounts, gone, tables, files }) {
  console.log(`\n${"Taula".padEnd(26)}${"falten".padStart(9)}${"canviades".padStart(12)}${"noves".padStart(8)}`);
  for (const { table, missing, changed, onlyNow } of tables) {
    console.log(`${table.name.padEnd(26)}${String(missing.length).padStart(9)}${String(changed.length).padStart(12)}${String(onlyNow).padStart(8)}`);
  }
  console.log(`\nLes que falten es tornen a posar i les canviades tornen a com eren a la còpia. Les noves no es toquen.`);
  console.log(`Fitxers que es tornen a pujar: ${files.length}. Comptes que es tornen a crear: ${accounts.length}.`);
  if (gone) {
    const rows = tables.reduce((sum, { ofGone }) => sum + ofGone, 0);
    console.log(`Comptes de la còpia que ja no existeixen: ${gone}. No es recuperen, ni les seves dades (${rows} files), perquè qui esborra el compte ho vol així.`);
  }
}

async function main() {
  if (existsSync(".env")) process.loadEnvFile();
  const { values, positionals } = parseArgs({
    allowPositionals: true,
    options: {
      taules: { type: "string" },
      projecte: { type: "string" },
      "amb-comptes": { type: "boolean", default: false },
      aplica: { type: "boolean", default: false },
    },
  });
  const [command, path] = positionals;

  if (command === "copia") {
    const parent = outsideGit(resolve(path ?? DEFAULT_PARENT));
    await makeCopy(await openProject(values.projecte), parent);
    // Only after a good copy, so there is always one left.
    const deleted = await deleteOldCopies(parent);
    if (deleted.length) console.log(`Còpies de més de tres mesos, esborrades: ${deleted.join(", ")}`);
    return;
  }

  if (command !== "restaura" || !path) throw new Error("Falta la carpeta de la còpia: node scripts/backup.mjs restaura <còpia>");
  const only = values.taules?.split(",").map((name) => name.trim());
  const names = [...TABLES.map((table) => table.name), FILES];
  const unknown = only?.filter((name) => !names.includes(name));
  if (unknown?.length) throw new Error(`No existeix: ${unknown.join(", ")}. Pots triar: ${names.join(", ")}`);

  const copy = await readCopy(resolve(path));
  console.log(`Còpia del ${new Date(copy.manifest.createdAt).toLocaleString("ca")}, de ${copy.manifest.project}`);
  const project = await openProject(values.projecte);
  const options = { withAccounts: values["amb-comptes"], only };
  showPlan(await compare(copy, project, options));
  if (!values.aplica) {
    console.log("\nNo s'ha canviat res. Per fer-ho, repeteix l'ordre amb --aplica.");
    return;
  }

  if ((await ask(`\nEscriu ${project.name} per restaurar en aquest projecte: `)) !== project.name) throw new Error("No s'ha canviat res.");
  console.log("Primer, una còpia de com està ara, per poder-ho desfer.");
  const before = await makeCopy(project, outsideGit(DEFAULT_PARENT), "_abans-de-restaurar");
  console.log("\nRestaurant…");
  const { clashes } = await restore(copy, project, options).catch((error) => {
    throw new Error(`${error.message}\nS'ha aturat a mitges: una part de les dades ja pot haver canviat. Com estaven abans: ${before}`);
  });
  if (!clashes.length) {
    console.log("Restaurat, i comprovat: les dades són iguals que les de la còpia.");
    return;
  }
  console.log("Restaurat, i comprovat, menys aquestes files. Xoquen amb una altra que ja hi ha, com ara una ressenya que la persona ha tornat a escriure:");
  for (const clash of clashes) console.log(`- ${clash}`);
}

main().catch((error) => {
  // Node's words for no connection; a paused Supabase project gives the same.
  console.error(`\n❌ ${error.message.replaceAll("fetch failed", "no s'hi pot connectar (tens internet? el projecte està en pausa?)")}`);
  process.exitCode = 1;
});
