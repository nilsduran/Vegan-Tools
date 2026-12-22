/**
 * @file report.ts
 * @description What a run leaves behind: a Markdown report with every criterion, who judged it,
 * the steps with their timings and the free-exploration notes. Reports go to exploratory/reports/
 * (git-ignored): they are for the person who ran the scenario.
 */

export type Verdict = "pass" | "fail" | "doubt" | "unrated";

export interface CriterionResult {
  id: string;
  text: string;
  kind: "auto" | "human";
  verdict: Verdict;
  note?: string;
}

export interface StepLog {
  n: number;
  title: string;
  shows: string;
  ms: number;
  screenshot?: string;
}

export interface Report {
  title: string;
  goal: string;
  persona: string;
  preconditions: string[];
  project: string;
  mode: "fixtures" | "live";
  startedAt: string;
  durationMs: number;
  steps: StepLog[];
  criteria: CriterionResult[];
  blockedWrites: string[];
  veganDishes: string[];
  exploratoryNotes: string;
}

/** "fail" if anything failed, "needs-review" if something is a doubt or was not rated, else "pass". */
export function overallVerdict(report: Pick<Report, "criteria">): "pass" | "fail" | "needs-review" {
  if (report.criteria.some((criterion) => criterion.verdict === "fail")) return "fail";
  if (report.criteria.some((criterion) => criterion.verdict === "doubt" || criterion.verdict === "unrated")) return "needs-review";
  return "pass";
}

const LABEL: Record<Verdict, string> = { pass: "Compleix", fail: "NO compleix", doubt: "Dubte", unrated: "Sense valorar" };
const OVERALL = { pass: "Tot correcte", fail: "Hi ha criteris que no es compleixen", "needs-review": "Cal revisar alguns criteris" };

export function renderReport(report: Report): string {
  const cell = (text: string) => text.replace(/\|/g, "\\|").replace(/\n/g, " ");
  const lines = [
    `# ${report.title}`,
    "",
    `**Resultat: ${OVERALL[overallVerdict(report)]}** · ${report.project} · ${report.mode === "live" ? "dades reals (en viu)" : "dades de prova"} · ${report.startedAt.slice(0, 16).replace("T", " ")} · ${Math.round(report.durationMs / 1000)} s`,
    "",
    `**Objectiu:** ${report.goal}`,
    "",
    `**Persona:** ${report.persona}`,
    "",
    "## Criteris",
    "",
    "| | Criteri | Qui | Resultat | Nota |",
    "|---|---|---|---|---|",
    ...report.criteria.map((c) => `| ${c.id} | ${cell(c.text)} | ${c.kind === "auto" ? "codi" : "persona"} | ${LABEL[c.verdict]} | ${cell(c.note ?? "")} |`),
    "",
    "## Passos",
    "",
    ...report.steps.map((s) => `${s.n}. **${s.title}** (${(s.ms / 1000).toFixed(1)} s) — ${s.shows}${s.screenshot ? ` — [captura](${s.screenshot})` : ""}`),
    "",
    "## Sandbox",
    "",
    report.blockedWrites.length === 0
      ? "Cap escriptura bloquejada: res ha intentat desar-se fora de la sandbox."
      : `Escriptures bloquejades (${report.blockedWrites.length}):\n\n${report.blockedWrites.map((w) => `- ${w}`).join("\n")}`,
    "",
  ];
  if (report.veganDishes.length > 0) {
    lines.push("## Plats que el sistema ha mostrat com a vegans", "", ...report.veganDishes.map((d) => `- ${d}`), "");
  }
  lines.push("## Exploratori", "", report.exploratoryNotes.trim() || "Sense notes.", "");
  return lines.join("\n");
}
