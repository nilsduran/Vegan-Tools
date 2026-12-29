/**
 * @file menu-copy.ts
 * @description First step of reading a menu: the dishes as they are printed, without judging them.
 * DeepSeek copies texts and photos, and Gemini the PDFs, the small photos and what DeepSeek could not read.
 */

import { GoogleGenAI, ThinkingLevel, MediaResolution } from "@google/genai";
import { generateWithFallback } from "./gemini.js";
import { MENU_COPY_MODEL, MENU_COPY_RESERVE_MODELS } from "./gemini-models.js";
import type { Upload } from "./menu-analyzer.js";
import { chat } from "./openrouter.js";

export interface CopiedDish {
  section: string;
  name: string;
  price: string;
  /** Its description and marks. */
  text: string;
  /** Only in PDFs. */
  page?: number;
}

export interface MenuCopy {
  isMenu: boolean;
  restaurantName: string;
  /** What the menu says that its marks mean. */
  legend: string;
  dishes: CopiedDish[];
}

/**
 * One line per dish costs a sixth of the JSON that the app asked for before. Each change needs a
 * comparison with real menus: a rule against tables of allergens refused a menu that had one.
 */
const instructions = (kind: "text" | "image" | "pdf") => `${
  { text: "Below is the text of a restaurant menu.", image: "This image is a page of a restaurant menu.", pdf: "This PDF is a restaurant menu." }[kind]
} If it is something else (an article, a recipe, reviews, a guide to several restaurants), answer only "NOT A MENU".
First write one line "RESTAURANT: " with the name of the restaurant, or "RESTAURANT: -" when it is not printed. Then one line "LEGEND: " with what the menu says its marks and icons mean, copied, or "LEGEND: -". Then list every food dish, from top to bottom, one per line, always with these three fields:
name|price|text
name: as printed, without translating. price: as printed, or - if there is none. When one entry offers fillings that change what it is made of, write one line for each. A set menu is one line, not one for each of its parts.
text: its description and marks, copied in only one language, or - if there is nothing. Copy; do not judge or guess.
Put a line "# section" before each section.${kind === "pdf" ? ' Put a line "@ number" where each page of the PDF starts.' : ""} Skip every drink, juice, smoothie, extra, sauce and loose ingredient. When the whole menu is repeated in several languages, list it once, in the first of them. Answer only with the lines.`;

const MAX_TOKENS = 12_000;
const COPY_TIMEOUT_MS = 70_000;

const orNothing = (value: string | undefined) => (value && value.trim() !== "-" ? value.trim() : "");

/** Reads the lines of an answer, whole or half-written. */
export function parseCopy(answer: string): MenuCopy {
  const copy: MenuCopy = { isMenu: !/^\W*NOT A MENU\b/i.test(answer), restaurantName: "", legend: "", dishes: [] };
  let section = "";
  let page: number | undefined;
  for (const line of answer.split("\n").map((text) => text.trim())) {
    const header = line.match(/^(RESTAURANT|LEGEND):\s*(.*)$/);
    const pageStart = line.match(/^@\s*(\d+)$/);
    if (header) {
      if (header[1] === "LEGEND") copy.legend = orNothing(header[2]);
      else copy.restaurantName = orNothing(header[2]);
    } else if (pageStart) {
      page = Number(pageStart[1]) || undefined;
    } else if (line.startsWith("#")) {
      section = line.replace(/^#+\s*/, "");
    } else {
      const [name, price, ...text] = line.split("|").map((field) => field.trim());
      if (!name || name === "-" || name === "name" || text.length === 0) continue;
      const dish = { section, name, price: orNothing(price), text: orNothing(text.join(" ")), page };
      const last = copy.dishes.at(-1);
      // A dish with two prices (half and whole) can come as two lines.
      if (last && last.section === section && last.name === name && last.text === dish.text) {
        if (dish.price && dish.price !== last.price) last.price = [last.price, dish.price].filter(Boolean).join(" / ");
      } else {
        copy.dishes.push(dish);
      }
    }
  }
  return copy;
}

/** Width and height of a JPEG or a PNG. */
export function imageSize(file: Buffer): { width: number; height: number } | undefined {
  if (file.length > 24 && file.readUInt32BE(0) === 0x89504e47) {
    return { width: file.readUInt32BE(16), height: file.readUInt32BE(20) };
  }
  if (file.length < 4 || file.readUInt16BE(0) !== 0xffd8) return undefined;
  for (let at = 2; at + 9 < file.length && file[at] === 0xff; at += 2 + file.readUInt16BE(at + 2)) {
    const marker = file[at + 1]!;
    if (marker >= 0xc0 && marker <= 0xcf && ![0xc4, 0xc8, 0xcc].includes(marker)) {
      return { width: file.readUInt16BE(at + 7), height: file.readUInt16BE(at + 5) };
    }
  }
  return undefined;
}

/** DeepSeek made up words in a photo 490 pixels wide, and read it well at twice the size. */
const SMALLEST_SIDE = 700;

function deepSeekReads({ mimetype, buffer }: Upload): boolean {
  if (mimetype.startsWith("text/")) return true;
  const size = imageSize(buffer);
  return size !== undefined && Math.min(size.width, size.height) >= SMALLEST_SIDE;
}

const kindOf = ({ mimetype }: Upload) =>
  mimetype.startsWith("text/") ? "text" : mimetype === "application/pdf" ? "pdf" : "image";

async function copyWithDeepSeek(upload: Upload, onText?: (text: string) => void): Promise<string> {
  const prompt = instructions(kindOf(upload));
  return chat({
    feature: "menu_copy",
    model: MENU_COPY_MODEL,
    maxTokens: MAX_TOKENS,
    timeoutMs: COPY_TIMEOUT_MS,
    onText,
    content: kindOf(upload) === "text"
      ? `${prompt}\n\nMENU:\n${upload.buffer.toString("utf8")}`
      : [
          { type: "image_url", image_url: { url: `data:${upload.mimetype};base64,${upload.buffer.toString("base64")}` } },
          { type: "text", text: prompt },
        ],
  });
}

async function copyWithGemini(upload: Upload, onText?: (text: string) => void): Promise<string> {
  const kind = kindOf(upload);
  const prompt = instructions(kind);
  const response = await generateWithFallback(new GoogleGenAI({ apiKey: process.env.GEMINI_API_KEY }), {
    contents: [{
      role: "user",
      parts: kind === "text"
        ? [{ text: `${prompt}\n\nMENU:\n${upload.buffer.toString("utf8")}` }]
        : [{ inlineData: { mimeType: upload.mimetype, data: upload.buffer.toString("base64") } }, { text: prompt }],
    }],
    config: {
      temperature: 0,
      maxOutputTokens: MAX_TOKENS,
      thinkingConfig: { thinkingLevel: ThinkingLevel.MINIMAL },
      ...(kind === "image" && { mediaResolution: MediaResolution.MEDIA_RESOLUTION_HIGH }),
    },
  }, {
    feature: "menu_copy",
    models: MENU_COPY_RESERVE_MODELS,
    budgetMs: COPY_TIMEOUT_MS,
    attemptTimeoutMs: COPY_TIMEOUT_MS,
    hedgeAfterMs: 40_000,
    tryNextOnAnyError: true,
    onText,
  });
  if (response.candidates?.[0]?.finishReason !== "STOP") throw new Error("The copy of the menu was cut short.");
  return response.text ?? "";
}

/** The dishes of one file. `onDishes` gets the ones copied so far. */
export async function copyMenu(upload: Upload, onDishes?: (dishes: CopiedDish[]) => void): Promise<MenuCopy> {
  // The last line may be half-written.
  const onText = onDishes && ((text: string) => onDishes(parseCopy(text.slice(0, text.lastIndexOf("\n") + 1)).dishes));
  if (deepSeekReads(upload)) {
    try {
      const copy = parseCopy(await copyWithDeepSeek(upload, onText));
      if (copy.dishes.length > 0 || !copy.isMenu) return copy;
    } catch (error) {
      console.warn("DeepSeek could not copy a menu; Gemini will.", error instanceof Error ? error.message : error);
    }
  }
  return parseCopy(await copyWithGemini(upload, onText));
}
