/**
 * @file scenario.ts
 * @description The runner for exploratory scenarios. A scenario is one person's journey through
 * the product, written so a human can read it: a goal, the criteria that say whether it worked
 * (some checked by code, some judged by the person), steps that stay on screen long enough to
 * follow, and a few minutes of free exploration at the end.
 *
 * Everything runs in a sandbox (see guard.ts): in-memory API, fresh browser profile, no writes
 * anywhere else. The run leaves a report in exploratory/reports/.
 */

import { mkdirSync, writeFileSync } from "node:fs";
import { resolve } from "node:path";
import { expect, test, type Page } from "@playwright/test";
import { installGuard } from "./guard.ts";
import { Overlay, type CheckShown, type ExploreGuide } from "./overlay.ts";
import { overallVerdict, renderReport, type CriterionResult, type Report, type StepLog, type Verdict } from "./report.ts";
import { API_ORIGIN, WEB_ORIGIN, mode } from "./sandbox.ts";

export interface CriterionDef {
  kind: "auto" | "human";
  /** The statement that must hold; it is what the report shows. */
  text: string;
  /** Human criteria: a yes/no question where "Sí" means `text` holds. Defaults to `text`. */
  question?: string;
  /** Human criteria: what to look at and what counts as yes or no, shown on demand. */
  help?: string;
}

export interface ScenarioDef {
  /** File-name friendly, e.g. "discover-and-decide". */
  id: string;
  title: string;
  /** One line: what the person wants to achieve. */
  goal: string;
  persona: string;
  /** Product areas it touches; `npm run explore -- --area search` runs every scenario tagged with it. */
  areas: string[];
  /** What must be true before it starts (fixtures, data, accounts). */
  preconditions: string[];
  criteria: Record<string, CriterionDef>;
}

export interface Session {
  page: Page;
  /** True when the real providers answer (Gemini, Geoapify…). Still nothing is stored. */
  live: boolean;
  /** One step: announced on screen, done, then held so you can see the result. */
  step(title: string, options: { shows: string; criteria?: string[] }, action: () => Promise<void>): Promise<void>;
  /** Checks an automatic criterion. Throw (or fail an expect) to fail it; return a string to add a note. */
  check(id: string, action: () => Promise<string | void>): Promise<void>;
  /** Asks the person to judge criteria. `detail` is evidence shown with the question. */
  judge(ids: string[], detail?: string): Promise<void>;
  /** Free exploration with a stated goal and things to try; the sandbox rules still apply. */
  explore(minutes?: number, guide?: ExploreGuide): Promise<void>;
  /** Answers an API call with fixture data. Does nothing in live mode, where the real answer is the point. */
  mock(pattern: RegExp, body: unknown, status?: number): Promise<void>;
  /** The dishes the system has shown as vegan so far (from the API answers), for the person to check. */
  veganDishes(): string[];
}

const FORBIDDEN_TERMS = /\bMenú\b|\bCarnista\b|Com arribar/i;
const MENU_ANSWER = /\/v1\/(?:restaurants\/[^/?]+\/menu|menus\/(?:analyses\/)?[^/?]+)(?:\?|$)/;
const REPORTS = resolve(import.meta.dirname, "../reports");

export function scenario(def: ScenarioDef, body: (session: Session) => Promise<void>) {
  test(def.title, { tag: def.areas.map((area) => `@${area}`) }, async ({ page, context }, testInfo) => {
    const started = new Date();
    const stamp = started.toISOString().slice(0, 16).replace(/[:T]/g, "-");
    const project = testInfo.project.name;
    const folder = `${stamp}-${def.id}-${project}`;

    const results = new Map<string, CriterionResult>(
      Object.entries(def.criteria).map(([id, c]) => [id, { id, text: c.text, kind: c.kind, verdict: "unrated" as Verdict }]),
    );
    const steps: StepLog[] = [];
    const failedSteps: CriterionResult[] = [];
    const blockedWrites: string[] = [];
    const pageErrors: string[] = [];
    const failedApiCalls: string[] = [];
    const forbidden = new Set<string>();
    const vegan = new Set<string>();
    let exploratoryNotes = "";
    let stepChecks: CheckShown[] = [];

    await installGuard(context, { web: WEB_ORIGIN, api: API_ORIGIN }, (reason) => blockedWrites.push(reason));
    const overlay = new Overlay(page, { paceMs: mode.paceMs, stepMode: mode.stepMode, unattended: mode.unattended });
    await overlay.install();

    page.on("pageerror", (error) => {
      const frame = (error.stack ?? "").split("\n")[1]?.trim() ?? "sense traça";
      pageErrors.push(`${error.message} (durant el pas ${steps.length + 1}; ${frame})`);
    });
    page.on("response", async (response) => {
      const url = response.url();
      if (/\/v1\//.test(url) && response.status() >= 500) failedApiCalls.push(`${response.status()} ${new URL(url).pathname}`);
      if (!MENU_ANSWER.test(url) || response.status() !== 200) return;
      try {
        const menu = (await response.json()) as { restaurantName?: string; sections?: Array<{ items?: Array<{ name?: string; verdict?: string }> }> };
        for (const section of menu.sections ?? [])
          for (const item of section.items ?? []) if (item.verdict === "vegan") vegan.add(`${menu.restaurantName ?? "?"} — ${item.name ?? "?"}`);
      } catch {
        // not JSON: not a menu answer
      }
    });

    const set = (id: string, verdict: Verdict, note?: string) => {
      const known = results.get(id);
      if (!known) throw new Error(`Criterion ${id} is not declared in the scenario.`);
      results.set(id, { ...known, verdict, note: note || undefined });
    };

    const session: Session = {
      page,
      live: mode.live,

      async step(title, options, action) {
        const n = steps.length + 1;
        stepChecks = [];
        const criteria = (options.criteria ?? []).map((id) => ({ id, text: def.criteria[id]?.text ?? id }));
        await overlay.announceStep(n, title, options.shows, criteria);
        const began = Date.now();
        const screenshot = `${folder}/step-${n}.png`;
        mkdirSync(resolve(REPORTS, folder), { recursive: true });
        try {
          await action();
        } catch (error) {
          // A step that cannot be completed is itself a finding: keep what the screen showed and stop here.
          await page.screenshot({ path: resolve(REPORTS, screenshot) }).catch(() => undefined);
          // eslint-disable-next-line no-control-regex
          const note = String((error as Error).message).replace(/\u001b\[[0-9;]*m/g, "").split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 3).join(" · ");
          failedSteps.push({ id: `P${n}`, kind: "auto", text: `El pas «${title}» es pot fer.`, verdict: "fail", note });
          steps.push({ n, title, shows: options.shows, ms: Date.now() - began, screenshot });
          throw error;
        }
        const ms = Date.now() - began;
        await page.screenshot({ path: resolve(REPORTS, screenshot) }).catch(() => undefined);
        const text = await page.evaluate(() => document.body.innerText).catch(() => "");
        const hit = text.match(FORBIDDEN_TERMS);
        if (hit) forbidden.add(`«${hit[0]}» al pas ${n}`);
        steps.push({ n, title, shows: options.shows, ms, screenshot });
        // The program's own results go on screen while the step is held, so they can be read and doubted.
        await overlay.showChecks(stepChecks);
        // A step that ends in a question for the person needs no timer: the question is the pause.
        const asksPerson = (options.criteria ?? []).some((id) => def.criteria[id]?.kind === "human");
        if (!asksPerson || mode.stepMode) await overlay.hold();
      },

      async check(id, action) {
        if (def.criteria[id]?.kind !== "auto") throw new Error(`${id} is not an automatic criterion.`);
        let verdict: Verdict = "pass";
        let note: string | undefined;
        try {
          note = (await action()) || undefined;
        } catch (error) {
          verdict = "fail";
          // eslint-disable-next-line no-control-regex
          note = String((error as Error).message).replace(/\u001b\[[0-9;]*m/g, "").split("\n").map((line) => line.trim()).filter(Boolean).slice(0, 3).join(" · ");
        }
        set(id, verdict, note);
        stepChecks.push({ id, verdict, note: note ?? "" });
      },

      async judge(ids, detail = "") {
        const items = ids.map((id) => {
          if (def.criteria[id]?.kind !== "human") throw new Error(`${id} is not a human criterion.`);
          const { text, question, help } = def.criteria[id]!;
          return { id, text, question, help };
        });
        for (const answer of await overlay.judge("Respon amb el que veus a la pantalla", items, detail)) set(answer.id, answer.verdict, answer.note);
      },

      async explore(minutes = 3, guide) {
        exploratoryNotes = await overlay.explore(minutes, guide);
      },

      async mock(pattern, bodyJson, status = 200) {
        if (mode.live) return;
        await page.route(pattern, (route) => route.fulfill({ status, contentType: "application/json", body: JSON.stringify(bodyJson) }));
      },

      veganDishes: () => [...vegan],
    };

    try {
      await body(session);
    } finally {
      // The same four checks apply to every scenario, so scenarios do not repeat them.
      const transversal: CriterionResult[] = [
        { id: "T1", kind: "auto", text: "Cap error de JavaScript a la pàgina.", verdict: pageErrors.length ? "fail" : "pass", note: pageErrors[0] },
        { id: "T2", kind: "auto", text: "Cap crida a l'API ha fallat amb un error del servidor.", verdict: failedApiCalls.length ? "fail" : "pass", note: failedApiCalls.slice(0, 3).join(", ") || undefined },
        { id: "T3", kind: "auto", text: "Res s'ha intentat desar fora de la sandbox.", verdict: blockedWrites.length ? "fail" : "pass", note: blockedWrites.slice(0, 3).join(", ") || undefined },
        { id: "T4", kind: "auto", text: "Terminologia del projecte: «Carta», «No vegà», «Indicacions».", verdict: forbidden.size ? "fail" : "pass", note: [...forbidden].join(", ") || undefined },
      ];
      const report: Report = {
        title: def.title,
        goal: def.goal,
        persona: def.persona,
        preconditions: def.preconditions,
        project,
        mode: mode.live ? "live" : "fixtures",
        startedAt: started.toISOString(),
        durationMs: Date.now() - started.getTime(),
        steps,
        criteria: [...results.values(), ...failedSteps, ...transversal],
        blockedWrites,
        veganDishes: [...vegan],
        exploratoryNotes,
      };
      mkdirSync(REPORTS, { recursive: true });
      const file = resolve(REPORTS, `${folder}.md`);
      writeFileSync(file, renderReport(report));
      const verdict = overallVerdict(report);
      await overlay.finish(`Informe: exploratory/reports/${folder}.md`).catch(() => undefined);
      console.log(`\n  ${def.title} [${project}] → ${verdict}\n  ${file}\n`);
      // Doubts and unrated criteria do not fail the run: the report says they need a person.
      expect(
        report.criteria.filter((criterion) => criterion.verdict === "fail").map((criterion) => `${criterion.id}: ${criterion.note ?? criterion.text}`),
        "criteria that failed",
      ).toEqual([]);
    }
  });
}
