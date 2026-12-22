import { describe, expect, it } from "vitest";
import { decide } from "./guard.ts";
import { overallVerdict, renderReport, type Report } from "./report.ts";

const sandbox = { web: "http://localhost:4173", api: "http://localhost:3099" };

describe("sandbox guard", () => {
  it("lets the app and the sandbox API through", () => {
    expect(decide({ url: "http://localhost:4173/map", method: "GET" }, sandbox).action).toBe("allow");
    expect(decide({ url: "http://localhost:3099/v1/menus/discover", method: "POST" }, sandbox).action).toBe("allow");
  });

  it("redirects any other API address (such as a baked-in production URL) to the sandbox", () => {
    expect(decide({ url: "https://vegan-tools-api.onrender.com/v1/visits?x=1", method: "POST" }, sandbox)).toEqual({
      action: "proxy",
      url: "http://localhost:3099/v1/visits?x=1",
    });
  });

  it("allows reads from elsewhere (tiles, fonts) but blocks every other write", () => {
    expect(decide({ url: "https://tile.openstreetmap.org/1/2/3.png", method: "GET" }, sandbox).action).toBe("allow");
    expect(decide({ url: "https://abc.supabase.co/auth/v1/token", method: "POST" }, sandbox)).toMatchObject({ action: "block" });
    expect(decide({ url: "https://abc.supabase.co/rest/v1/visits", method: "DELETE" }, sandbox)).toMatchObject({
      action: "block",
      reason: "DELETE abc.supabase.co/rest/v1/visits",
    });
  });
});

const report = (verdicts: Array<"pass" | "fail" | "doubt" | "unrated">): Report => ({
  title: "Prova",
  goal: "Objectiu",
  persona: "Persona",
  preconditions: [],
  project: "desktop",
  mode: "fixtures",
  startedAt: "2026-11-28T10:00:00.000Z",
  durationMs: 61_000,
  steps: [{ n: 1, title: "Obro el mapa", shows: "El mapa", ms: 1500 }],
  criteria: verdicts.map((verdict, index) => ({ id: `C${index + 1}`, text: "Criteri | amb barra", kind: index % 2 ? "human" : "auto", verdict })),
  blockedWrites: [],
  veganDishes: ["Bol de quinoa"],
  exploratoryNotes: "",
});

describe("report", () => {
  it("fails on any failure, asks for review on doubts, passes only when all pass", () => {
    expect(overallVerdict(report(["pass", "fail", "doubt"]))).toBe("fail");
    expect(overallVerdict(report(["pass", "doubt"]))).toBe("needs-review");
    expect(overallVerdict(report(["pass", "unrated"]))).toBe("needs-review");
    expect(overallVerdict(report(["pass", "pass"]))).toBe("pass");
  });

  it("renders criteria, steps, sandbox status and vegan dishes in Markdown", () => {
    const text = renderReport(report(["pass", "fail"]));
    expect(text).toContain("**Resultat: Hi ha criteris que no es compleixen**");
    expect(text).toContain("| C2 | Criteri \\| amb barra | persona | NO compleix |");
    expect(text).toContain("1. **Obro el mapa** (1.5 s)");
    expect(text).toContain("Cap escriptura bloquejada");
    expect(text).toContain("- Bol de quinoa");
  });
});
