import { afterEach, expect, it, vi } from "vitest";
import { generateSafeUUID } from "./uuid";

const V4 = /^[0-9a-f]{8}-[0-9a-f]{4}-4[0-9a-f]{3}-[89ab][0-9a-f]{3}-[0-9a-f]{12}$/;

afterEach(() => vi.unstubAllGlobals());

it("gives a different id each time, also without HTTPS, where randomUUID is missing", () => {
  expect(generateSafeUUID()).toMatch(V4);
  const { crypto } = globalThis;
  vi.stubGlobal("crypto", { getRandomValues: (buffer: Uint8Array<ArrayBuffer>) => crypto.getRandomValues(buffer) });
  const ids = [generateSafeUUID(), generateSafeUUID()];
  for (const id of ids) expect(id).toMatch(V4);
  expect(ids[0]).not.toBe(ids[1]);
});
