/**
 * @file pdf-pages.ts
 * @description Takes out of a PDF the pages that repeat the menu in another language, so that they are
 * not paid for in every step. A translated page is recognised by its prices, with no AI.
 */

import { getDocumentProxy, extractText } from "unpdf";

export interface PdfPages {
  buffer: Buffer;
  /** The number that each page had in the original. */
  pages: number[];
}

/** Two pages with fewer different prices than this can be alike by chance. */
const ENOUGH_PRICES = 6;
/** How much of their prices two pages share when one is a translation of the other. */
const SAME_PRICES = 0.85;

function pricesOf(text: string): string[] {
  return (text.match(/\d{1,3}[.,]\d{1,2}(?!\d)|\d{1,3}(?=\s?€)/g) ?? []).map((price) => Number(price.replace(",", ".")).toFixed(2));
}

/** Shared prices over all the prices of both, counting the ones that come several times. */
function likeness(some: string[], others: string[]): number {
  const left = [...others];
  const shared = some.filter((price) => {
    const at = left.indexOf(price);
    if (at >= 0) left.splice(at, 1);
    return at >= 0;
  }).length;
  return shared / (some.length + others.length - shared);
}

/** The pages that are not a translation of an earlier one, from 1. */
export function pagesToRead(texts: string[]): number[] {
  const read: Array<{ page: number; prices: string[] }> = [];
  texts.forEach((text, index) => {
    const prices = pricesOf(text);
    const repeated = new Set(prices).size >= ENOUGH_PRICES && read.some((earlier) => likeness(prices, earlier.prices) >= SAME_PRICES);
    if (!repeated) read.push({ page: index + 1, prices });
  });
  return read.map(({ page }) => page);
}

/** The same PDF without its repeated pages, or undefined when there are none or it cannot be opened. */
export async function withoutRepeatedPages(file: Buffer): Promise<PdfPages | undefined> {
  try {
    // The reader keeps the bytes it is given: it gets a copy.
    const pdf = await getDocumentProxy(new Uint8Array(file));
    if (pdf.numPages < 2) return undefined;
    const { text } = await extractText(pdf, { mergePages: false });
    const pages = pagesToRead(text);
    if (pages.length === pdf.numPages) return undefined;
    const smaller = await pdf.extractPages([{ document: null, includePages: pages.map((page) => page - 1) }]);
    return smaller?.length ? { buffer: Buffer.from(smaller), pages } : undefined;
  } catch {
    return undefined;
  }
}
