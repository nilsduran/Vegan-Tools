import { describe, expect, it } from "vitest";
import { pagesToRead, withoutRepeatedPages } from "./pdf-pages.js";

const CATALAN = "Amanida 9,00 Hummus 6,50 Sopa 7,20 Arròs 12,00 Pizza 11,50 Pa 0,80 Flam 4,00";

/** A PDF with one line of text on each page. */
function pdfOf(lines: string[]): Buffer {
  const objects = [
    "<</Type/Catalog/Pages 2 0 R>>",
    `<</Type/Pages/Count ${lines.length}/Kids[${lines.map((_, index) => `${4 + index * 2} 0 R`).join(" ")}]>>`,
    "<</Type/Font/Subtype/Type1/BaseFont/Helvetica>>",
    ...lines.flatMap((line, index) => {
      const stream = `BT /F1 12 Tf 20 700 Td (${line}) Tj ET`;
      return [
        `<</Type/Page/Parent 2 0 R/MediaBox[0 0 600 800]/Resources<</Font<</F1 3 0 R>>>>/Contents ${5 + index * 2} 0 R>>`,
        `<</Length ${stream.length}>>stream\n${stream}\nendstream`,
      ];
    }),
  ];
  let file = "%PDF-1.4\n";
  const starts = objects.map((object, index) => {
    const start = file.length;
    file += `${index + 1} 0 obj${object}endobj\n`;
    return start;
  });
  const table = file.length;
  file += `xref\n0 ${objects.length + 1}\n0000000000 65535 f \n${starts.map((start) => `${String(start).padStart(10, "0")} 00000 n \n`).join("")}`;
  file += `trailer<</Size ${objects.length + 1}/Root 1 0 R>>\nstartxref\n${table}\n%%EOF`;
  return Buffer.from(file, "latin1");
}

describe("pagesToRead", () => {
  it("leaves out a translation, also with other decimal marks", () => {
    expect(pagesToRead(["Can Prova", CATALAN, "Salad 9.00 Hummus 6.50 Soup 7.20 Rice 12.00 Pizza 11.50 Bread 0.80 Flan 4.00"])).toEqual([1, 2]);
  });

  it("keeps pages with other prices, with few of them or with none", () => {
    expect(pagesToRead([CATALAN, "Vedella 19,00 Peix 21,50 Xai 17,20 Pop 22,00 Pizza 11,50 Pa 0,80 Flam 4,00"])).toEqual([1, 2]);
    expect(pagesToRead(["Pizza 9,00 Pasta 9,00 Arròs 12,00", "Peix 9,00 Carn 9,00 Ous 12,00"])).toEqual([1, 2]);
    expect(pagesToRead(["", ""])).toEqual([1, 2]);
  });
});

describe("withoutRepeatedPages", () => {
  it("takes the translation out and remembers the original pages", async () => {
    const smaller = await withoutRepeatedPages(pdfOf([CATALAN, CATALAN.replace("Amanida", "Salad"), "Al.lergens"]));
    expect(smaller?.pages).toEqual([1, 3]);
    expect(await withoutRepeatedPages(smaller!.buffer)).toBeUndefined();
  });

  it("leaves a PDF without repeated pages, or that cannot be opened, as it is", async () => {
    expect(await withoutRepeatedPages(pdfOf([CATALAN, "Vins"]))).toBeUndefined();
    expect(await withoutRepeatedPages(Buffer.from("no"))).toBeUndefined();
  });
});
