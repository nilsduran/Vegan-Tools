import { afterEach, describe, expect, it, vi } from "vitest";
import { shrinkPhoto } from "./shrinkPhoto";

const file = (size: number, type: string) => new File([new Uint8Array(size)], "photo", { type });

describe("shrinkPhoto", () => {
  afterEach(() => void vi.unstubAllGlobals());

  it("sends small photos and PDFs as they are", async () => {
    const decode = vi.fn();
    vi.stubGlobal("createImageBitmap", decode);
    const small = file(1_000, "image/jpeg");
    const pdf = file(2_000_000, "application/pdf");
    expect(await shrinkPhoto(small, 2048)).toBe(small);
    expect(await shrinkPhoto(pdf, 2048)).toBe(pdf);
    expect(decode).not.toHaveBeenCalled();
  });

  it("sends the original when the browser cannot read the format", async () => {
    vi.stubGlobal("createImageBitmap", vi.fn().mockRejectedValue(new Error("unsupported")));
    const heic = file(2_000_000, "image/heic");
    expect(await shrinkPhoto(heic, 2048)).toBe(heic);
  });
});
