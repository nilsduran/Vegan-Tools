import { describe, expect, it } from "vitest";
import { parseOpenCheck } from "./open-check.ts";

const sources = ["https://www.timeout.es/barcelona/es/restaurantes/rasoterra"];

describe("parseOpenCheck", () => {
  it("accepts closed only with a cited source", () => {
    const text = '{"status":"closed","evidence":"Time Out diu que va tancar l\'abril del 2026."}';
    expect(parseOpenCheck(text, sources).status).toBe("closed");
    expect(parseOpenCheck(text, []).status).toBe("unknown");
  });

  it("reads JSON inside a code fence and keeps the sources", () => {
    const result = parseOpenCheck('```json\n{"status":"open","evidence":"Obert segons el web."}\n```', sources);
    expect(result).toMatchObject({ status: "open", sources });
  });

  it("turns anything unreadable or unexpected into unknown", () => {
    expect(parseOpenCheck(undefined, sources).status).toBe("unknown");
    expect(parseOpenCheck("No ho sé", sources).status).toBe("unknown");
    expect(parseOpenCheck('{"status":"maybe"}', sources).status).toBe("unknown");
    expect(parseOpenCheck("{not json}", sources).status).toBe("unknown");
  });
});
