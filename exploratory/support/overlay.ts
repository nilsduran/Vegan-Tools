/**
 * @file overlay.ts
 * @description The bar at the bottom of the page that makes a scenario readable by a person: what
 * step this is, what you should be seeing, how long until the next one, and the buttons to judge
 * a criterion. The browser side is a Shadow-DOM script (it cannot clash with the app's styles);
 * the Node side drives it and waits for the person's answers.
 */

import { EventEmitter } from "node:events";
import type { Page } from "@playwright/test";
import type { Verdict } from "./report.ts";

export interface Criterion {
  id: string;
  text: string;
  /** Yes/no question shown when a person judges it; "Sí" always means the criterion is met. */
  question?: string;
  /** What to look at and what counts as yes or no; shown on demand. */
  help?: string;
}

/** What the program checked by itself in a step, shown on the bar so a person can see it. */
export interface CheckShown {
  id: string;
  verdict: string;
  note: string;
}

export interface ExploreGuide {
  /** What this free exploration is for, in one sentence. */
  goal: string;
  /** Concrete things to try, so the time goes to the point of the scenario and not to random bug hunting. */
  tries?: string[];
}

type OverlayState =
  | { kind: "step"; n: number; title: string; shows: string; criteria: Criterion[]; progress: number; stepMode: boolean; checks?: CheckShown[] }
  | { kind: "judge"; title: string; items: Criterion[]; detail: string }
  | { kind: "explore"; minutes: number; endsAt: number; goal?: string; tries?: string[]; frozen?: number; notes?: string }
  | { kind: "done"; text: string };

/** Runs in the page. Plain JavaScript on purpose: it is serialised and injected. */
const BROWSER_SCRIPT = `(() => {
  if (window.__explore) return;
  let host = null, root = null, state = null, minimised = false, timer = null;
  const KEY = "__explore_state";
  const el = (tag, attrs, ...children) => {
    const node = document.createElement(tag);
    for (const [k, v] of Object.entries(attrs || {})) k === "text" ? (node.textContent = v) : node.setAttribute(k, v);
    for (const child of children) if (child) node.append(child);
    return node;
  };
  const css = \`
    :host { all: initial; }
    .bar { font: 14px/1.4 system-ui, sans-serif; background: #14231b; color: #f3f7f4; padding: 10px 14px 12px; border-top: 3px solid #6fcf97;
           box-shadow: 0 -4px 18px rgba(0,0,0,.35); max-height: 55vh; overflow: auto; }
    .row { display: flex; gap: 10px; align-items: baseline; flex-wrap: wrap; }
    .tag { background: #6fcf97; color: #0d1a12; font-weight: 700; border-radius: 4px; padding: 1px 8px; font-size: 12px; }
    h1 { font-size: 15px; margin: 0; font-weight: 700; }
    p { margin: 4px 0 0; color: #cfe3d6; } p b { color: #fff; }
    ul { margin: 6px 0 0; padding-left: 18px; color: #cfe3d6; } li { margin: 2px 0; }
    .progress { height: 4px; background: #2c4a3a; border-radius: 2px; margin-top: 8px; } .progress > i { display: block; height: 100%; background: #6fcf97; border-radius: 2px; transition: width .2s linear; }
    button { font: inherit; border: 0; border-radius: 6px; padding: 5px 12px; cursor: pointer; background: #2c4a3a; color: #f3f7f4; }
    button.primary { background: #6fcf97; color: #0d1a12; font-weight: 700; } button.on { outline: 2px solid #fff; }
    button.pass.on { background: #2e9d5b; } button.fail.on { background: #c0392b; } button.doubt.on { background: #d4a017; color: #111; }
    .crit { margin: 8px 0; padding: 8px; background: #1d3328; border-radius: 6px; } .crit .btns { margin-top: 6px; display: flex; gap: 6px; flex-wrap: wrap; }
    .q { font-weight: 700; font-size: 15px; } .help { background: #14231b; border-radius: 6px; padding: 6px 8px; margin: 6px 0 0; } .help[hidden] { display: none; }
    button.link { background: none; padding: 2px 0 0; color: #6fcf97; text-decoration: underline; display: block; }
    textarea { width: 100%; box-sizing: border-box; margin-top: 6px; font: inherit; border-radius: 6px; border: 0; padding: 6px; min-height: 52px; }
    .right { margin-left: auto; display: flex; gap: 6px; }
    @media (max-width: 600px) { .bar { font-size: 13px; padding: 8px 10px 10px; } }
  \`;
  function emit(event) { if (window.__explore_emit) window.__explore_emit(event); }
  function mount() {
    if (host && host.isConnected) return;
    host = document.createElement("div");
    host.style.cssText = "all:initial;position:fixed;left:0;right:0;bottom:0;z-index:2147483647;";
    root = host.attachShadow({ mode: "open" });
    document.documentElement.appendChild(host);
  }
  function render(next) {
    state = next;
    try { sessionStorage.setItem(KEY, JSON.stringify(next)); } catch (_) {}
    clearInterval(timer);
    mount();
    root.replaceChildren(el("style", { text: css }));
    if (!state) return;
    const bar = el("div", { class: "bar" });
    root.append(bar);
    if (state.kind === "step") {
      const top = el("div", { class: "row" }, el("span", { class: "tag", text: "Pas " + state.n }), el("h1", { text: state.title }));
      const right = el("div", { class: "right" });
      const pause = el("button", { text: "Pausa" });
      pause.onclick = () => { const on = pause.classList.toggle("on"); pause.textContent = on ? "Continua" : "Pausa"; emit({ type: "pause", paused: on }); };
      const skip = el("button", { class: "primary", text: state.stepMode ? "Següent ▶" : "Salta ▶" });
      skip.onclick = () => emit({ type: "next" });
      right.append(pause, skip);
      top.append(right);
      bar.append(top, el("p", {}, el("b", { text: "Hauries de veure: " }), document.createTextNode(state.shows)));
      if (state.criteria.length) bar.append(el("ul", {}, ...state.criteria.map((c) => el("li", { text: c.id + " — " + c.text }))));
      if (state.checks && state.checks.length) bar.append(el("p", {}, el("b", { text: "Comprovat pel programa: " }), document.createTextNode(state.checks.map((c) => (c.verdict === "pass" ? "✔ " : "✘ ") + c.id + (c.note ? " (" + c.note + ")" : "")).join("  ·  "))));
      const fill = el("i", {}); fill.style.width = Math.round(state.progress * 100) + "%";
      if (!state.stepMode) bar.append(el("div", { class: "progress" }, fill));
    } else if (state.kind === "judge") {
      bar.append(el("div", { class: "row" }, el("span", { class: "tag", text: "Pregunta" }), el("h1", { text: state.title })));
      if (state.detail) bar.append(el("p", { text: state.detail }));
      const answers = {};
      const send = el("button", { class: "primary", text: "Envia i continua" });
      send.disabled = true;
      for (const item of state.items) {
        const note = el("textarea", { placeholder: "Vols afegir-hi res? Què has vist? (opcional)" });
        const block = el("div", { class: "crit" }, el("div", { class: "q" }, document.createTextNode(item.question || item.text)));
        if (item.help) {
          const help = el("p", { class: "help", text: item.help });
          help.hidden = true;
          const more = el("button", { class: "link", text: "Explica-m'ho" });
          more.onclick = () => { help.hidden = !help.hidden; more.textContent = help.hidden ? "Explica-m'ho" : "Amaga l'ajuda"; };
          block.append(more, help);
        }
        const buttons = el("div", { class: "btns" });
        for (const [verdict, label] of [["pass", "Sí"], ["fail", "No"], ["doubt", "No ho sé"]]) {
          const b = el("button", { class: verdict, text: label });
          b.onclick = () => { answers[item.id] = verdict; buttons.querySelectorAll("button").forEach((x) => x.classList.remove("on")); b.classList.add("on"); send.disabled = state.items.some((i) => !answers[i.id]); };
          buttons.append(b);
        }
        block.append(buttons, note);
        block.__note = note;
        bar.append(block);
      }
      send.onclick = () => emit({ type: "answers", answers: state.items.map((i, idx) => ({ id: i.id, verdict: answers[i.id], note: bar.querySelectorAll(".crit")[idx].__note.value })) });
      bar.append(send);
    } else if (state.kind === "explore") {
      const clock = el("span", { class: "tag", text: "" });
      const notes = el("textarea", { placeholder: "Què has provat? Què t'ha sorprès? (es desa a l'informe)" });
      notes.value = state.notes || "";
      notes.oninput = () => { state.notes = notes.value; try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {} emit({ type: "notes", text: notes.value }); };
      const end = el("button", { class: "primary", text: "Acabar" });
      end.onclick = () => emit({ type: "end" });
      let frozen = typeof state.frozen === "number" ? state.frozen : null;
      const pause = el("button", { text: frozen !== null ? "Continua" : "Pausa" });
      if (frozen !== null) pause.classList.add("on");
      pause.onclick = () => {
        const on = pause.classList.toggle("on");
        pause.textContent = on ? "Continua" : "Pausa";
        if (on) frozen = Math.max(0, state.endsAt - Date.now()); else { state.endsAt = Date.now() + frozen; frozen = null; }
        try { sessionStorage.setItem(KEY, JSON.stringify(state)); } catch (_) {}
        emit({ type: "pause", paused: on });
      };
      bar.append(el("div", { class: "row" }, el("span", { class: "tag", text: "Exploratori" }), el("h1", { text: state.goal || "Fes el que vulguis, com un usuari normal." }), clock, el("div", { class: "right" }, pause, end)));
      if (state.tries && state.tries.length) bar.append(el("p", { text: "Prova, per exemple:" }), el("ul", {}, ...state.tries.map((t) => el("li", { text: t }))));
      bar.append(el("p", { text: "Centra't en això. Si veus un error d'una altra zona, apunta'l només si és greu. Res es desa fora de la sandbox." }), notes);
      const tick = () => { const left = frozen !== null ? frozen : Math.max(0, state.endsAt - Date.now()); clock.textContent = Math.floor(left / 60000) + ":" + String(Math.floor(left / 1000) % 60).padStart(2, "0"); };
      tick(); timer = setInterval(tick, 500);
    } else if (state.kind === "done") {
      bar.append(el("div", { class: "row" }, el("span", { class: "tag", text: "Fet" }), el("h1", { text: state.text })));
    }
  }
  window.__explore = { render, progress(value) { if (state && state.kind === "step") { const i = root && root.querySelector(".progress > i"); if (i) i.style.width = Math.round(value * 100) + "%"; } } };
  const restore = () => { try { const saved = sessionStorage.getItem(KEY); if (saved) render(JSON.parse(saved)); } catch (_) {} };
  if (document.readyState === "loading") document.addEventListener("DOMContentLoaded", restore); else restore();
})();`;

export interface Answer {
  id: string;
  verdict: Verdict;
  note: string;
}

export class Overlay {
  private readonly events = new EventEmitter();
  private paused = false;
  private skip = false;
  private last: OverlayState | undefined;
  private notes = "";

  constructor(
    private readonly page: Page,
    private readonly options: { paceMs: number; stepMode: boolean; unattended: boolean },
  ) {}

  async install() {
    await this.page.exposeBinding("__explore_emit", (_source, event: { type: string } & Record<string, unknown>) => {
      if (event.type === "pause") this.paused = Boolean(event.paused);
      if (event.type === "next") {
        this.skip = true;
        this.events.emit("next");
      }
      if (event.type === "notes") this.notes = String(event.text ?? "");
      this.events.emit(event.type, event);
    });
    await this.page.addInitScript(BROWSER_SCRIPT);
    // The script restores the bar after a full page load; this covers the load in between.
    this.page.on("domcontentloaded", () => void this.draw());
  }

  private async draw() {
    if (this.options.unattended) return;
    try {
      // The notes typed so far go along, so a page reload during the exploration does not empty the box.
      const state = this.last?.kind === "explore" ? { ...this.last, notes: this.notes } : this.last;
      await this.page.evaluate(`window.__explore && window.__explore.render(${JSON.stringify(state ?? null)})`);
    } catch {
      // The page is navigating: the init script redraws from sessionStorage on arrival.
    }
  }

  private async show(state: OverlayState | undefined) {
    this.last = state;
    await this.draw();
  }

  private waitFor<T>(type: string): Promise<T> {
    return new Promise((done) => this.events.once(type, done));
  }

  /** Announces a step and holds so the person can see what is on screen. */
  async announceStep(n: number, title: string, shows: string, criteria: Criterion[]) {
    this.skip = false;
    await this.show({ kind: "step", n, title, shows, criteria, progress: 0, stepMode: this.options.stepMode });
  }

  /** Adds the program's own results to the step on screen, before the hold, so they can be read. */
  async showChecks(checks: CheckShown[]) {
    if (this.last?.kind === "step") await this.show({ ...this.last, checks });
  }

  /** The pause after a step's action: a fixed time, or until "Següent" in step mode. */
  async hold() {
    if (this.options.unattended) return;
    if (this.options.stepMode) {
      await this.waitFor("next");
      return;
    }
    const total = this.options.paceMs;
    let remaining = total;
    while (remaining > 0 && !this.skip) {
      if (!this.paused) remaining -= 200;
      try {
        await this.page.evaluate(`window.__explore && window.__explore.progress(${1 - remaining / total})`);
      } catch {
        // navigating
      }
      await this.page.waitForTimeout(200);
    }
  }

  /** Blocks until the person has judged every criterion. Unattended runs leave them unrated. */
  async judge(title: string, items: Criterion[], detail: string): Promise<Answer[]> {
    if (this.options.unattended) return items.map((item) => ({ id: item.id, verdict: "unrated" as Verdict, note: "" }));
    await this.show({ kind: "judge", title, items, detail });
    const { answers } = await this.waitFor<{ answers: Answer[] }>("answers");
    await this.show(undefined);
    return answers;
  }

  /** Free exploration for a few minutes. Returns the notes the person wrote. */
  async explore(minutes: number, guide?: ExploreGuide): Promise<string> {
    if (this.options.unattended) return "";
    this.paused = false;
    this.notes = "";
    let remaining = minutes * 60_000;
    let ended = false;
    const onEnd = () => {
      ended = true;
    };
    this.events.once("end", onEnd);
    // Keeps the state a page reload would restore in step with the clock and the pause button.
    const onPause = (event: { paused?: boolean }) => {
      if (this.last?.kind === "explore") {
        this.last = { ...this.last, endsAt: Date.now() + remaining, frozen: event.paused ? remaining : undefined };
      }
    };
    this.events.on("pause", onPause);
    await this.show({ kind: "explore", minutes, endsAt: Date.now() + remaining, goal: guide?.goal, tries: guide?.tries });
    let before = Date.now();
    while (!ended && remaining > 0) {
      await this.page.waitForTimeout(250);
      const now = Date.now();
      if (!this.paused) remaining -= now - before;
      before = now;
    }
    this.events.off("pause", onPause);
    this.events.off("end", onEnd);
    await this.show(undefined);
    return this.notes;
  }

  async finish(text: string) {
    await this.show({ kind: "done", text });
    if (!this.options.unattended) await this.page.waitForTimeout(2500);
  }
}
