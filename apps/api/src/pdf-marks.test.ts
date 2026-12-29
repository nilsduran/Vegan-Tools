import { describe, expect, it } from "vitest";
import { veganMarksInPdf } from "./pdf-marks.js";

/** A one-page PDF with this content. */
function pdf(content: string): Buffer {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    "<</Type/Pages/Kids[3 0 R]/Count 1>>",
    "<</Type/Page/Parent 2 0 R/MediaBox[0 0 400 600]/Resources<</Font<</F 4 0 R/Signs 6 0 R>>>>/Contents 5 0 R>>",
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    `<</Length ${content.length}>>stream\n${content}\nendstream`,
    "<</Type/Font/Subtype/Type1/BaseFont/Courier>>",
  ];
  let file = "%PDF-1.4\n";
  const starts = objects.map((object, index) => {
    const start = file.length;
    file += `${index + 1} 0 obj${object}endobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 7\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("")}`;
  return Buffer.from(`${file}trailer<</Size 7/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`);
}

/** With the same font, the reader joins the asterisks and the name that follows. */
const write = (text: string, x: number, y: number) => `BT /${text.startsWith("*") ? "Signs" : "F"} 10 Tf ${x} ${y} Td (${text}) Tj ET\n`;
const GREEN = "0.2 0.5 0.3";
const BROWN = "0.5 0.4 0.3";
/** A star with this many tips: another number of tips is another icon. */
function icon(tips: number, colour: string, x: number, y: number): string {
  const points = Array.from({ length: tips * 2 }, (_, index) => {
    const angle = (index * Math.PI) / tips;
    const radius = index % 2 ? 2 : 5;
    return `${(x + 5 + radius * Math.cos(angle)).toFixed(2)} ${(y + 4 + radius * Math.sin(angle)).toFixed(2)}`;
  });
  return `${colour} rg ${points[0]} m ${points.slice(1).map((point) => `${point} l`).join(" ")} h f 0 g\n`;
}
const named = (...names: string[]) => names.map((name) => ({ name }));

describe("veganMarksInPdf", () => {
  it("tells the vegan icon from the vegetarian one when only the colour changes", async () => {
    const file = pdf(
      write("Hummus", 20, 500) + icon(9, GREEN, 20, 480)
      + write("Braves", 20, 440) + icon(9, BROWN, 20, 420)
      + write("Falafel", 20, 380) + icon(12, BROWN, 20, 360)
      + icon(9, GREEN, 20, 50) + write("Plat 100% vega", 34, 50) + icon(9, BROWN, 200, 50) + write("Vegetaria", 214, 50),
    );
    expect(await veganMarksInPdf(file, named("Hummus", "Braves", "Falafel", "Sopa"))).toEqual([true, false, false, undefined]);
  });

  it("accepts the icon in another colour when the other icons have another shape", async () => {
    const file = pdf(
      write("Hummus", 20, 500) + icon(9, BROWN, 70, 500) + write("Som tam", 20, 440) + icon(12, BROWN, 70, 440)
      + icon(9, GREEN, 20, 50) + write("Vegan", 34, 50) + icon(12, GREEN, 200, 50) + write("Gluten free", 214, 50),
    );
    expect(await veganMarksInPdf(file, named("Hummus", "Som tam"))).toEqual([true, false]);
  });

  it("reads asterisks", async () => {
    const file = pdf(
      write("**", 5, 502) + write("EDAMAME", 20, 500) + write("*", 9, 442) + write("TRUFAS", 20, 440) + write("**", 5, 382) + write("GYOZAS", 20, 380)
      + write("*", 14, 52) + write("vegetariano", 20, 50) + write("**", 100, 52) + write("vegano", 112, 50),
    );
    expect(await veganMarksInPdf(file, named("EDAMAME", "TRUFAS", "GYOZAS (5 unid.)"))).toEqual([true, false, true]);
  });

  it("does not answer without a legend that explains several marks, or for a dish named twice with different marks", async () => {
    const logo = write("Hummus", 20, 500) + icon(9, GREEN, 70, 500) + write("Braves", 20, 440) + icon(9, GREEN, 20, 50) + write("vegan", 34, 50);
    expect(await veganMarksInPdf(pdf(logo), named("Hummus", "Braves"))).toEqual([undefined, undefined]);
    const twice = write("BOWL", 20, 500) + icon(9, GREEN, 70, 500) + write("BOWL", 20, 440)
      + icon(9, GREEN, 20, 50) + write("Vegan", 34, 50) + icon(12, GREEN, 200, 50) + write("Gluten free", 214, 50);
    expect(await veganMarksInPdf(pdf(twice), named("BOWL"))).toEqual([undefined]);
    expect(await veganMarksInPdf(Buffer.from("not a pdf"), named("BOWL"))).toEqual([undefined]);
  });
});
