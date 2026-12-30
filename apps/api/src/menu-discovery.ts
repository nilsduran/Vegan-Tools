/**
 * @file menu-discovery.ts
 * @description Automated menu crawler and asset fetcher for restaurant websites.
 * Crawls homepage links for PDF/HTML menus with built-in SSRF protection (DNS resolution validation,
 * private IP filtering) and size limits.
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent } from "undici";
import { coversWholeWeek, normalizeOpeningHours } from "@vegan-tools/domain";
import { attribute, htmlElements, openTags, removeElements } from "./html-scan.js";

export const safeMenuAgent = new Agent({
  connect: {
    lookup: (hostname, options, callback) => {
      const cb = (typeof options === "function" ? options : callback) as (
        err: NodeJS.ErrnoException | Error | null,
        address?: unknown,
        family?: number,
      ) => void;
      const opts = (typeof options === "object" && options !== null ? options : {}) as {
        all?: boolean;
      };
      lookup(hostname, { all: true })
        .then((addresses) => {
          const valid = addresses.filter((entry) => !isPrivateAddress(entry.address));
          if (valid.length === 0) {
            cb(new Error("The restaurant website does not resolve to a public address."), "", 4);
          } else if (opts.all) {
            cb(null, valid);
          } else {
            const first = valid[0]!;
            cb(null, first.address, first.family);
          }
        })
        .catch((err) => {
          cb(err as Error, "", 4);
        });
    },
  },
});

interface MenuFile {
  filename: string;
  mimetype: string;
  buffer: Buffer;
}

export interface DiscoveredMenu {
  upload: MenuFile;
  /** Pictures of the menu found on the page, when its text does not have the dishes. */
  images?: MenuFile[];
  sourceUrl: string;
  openingHours?: string;
  /** The website has more sections of the menu, and they could not be opened. */
  incomplete?: boolean;
}

export interface MenuDiscoverer {
  discover(websiteUrl: string): Promise<DiscoveredMenu>;
}

/** Why a website could not be read, in words for the person who asked (i18n.ts has them in Catalan). */
export class MenuDiscoveryError extends Error {}

const NOT_OPENED = "The restaurant's website could not be opened. Upload photos or a PDF of the menu.";
const NOT_ALLOWED = "The restaurant's website does not let us read it. Upload photos or a PDF of the menu.";
const PAGE_GONE = "This page no longer exists. Look for the menu on the restaurant's website, or upload photos or a PDF.";
const TOO_LARGE = "The menu on the website is too large. Upload photos or a PDF of the menu.";

function readableError(error: unknown): MenuDiscoveryError {
  const message = error instanceof Error ? error.message : "";
  const status = Number(message.match(/website returned (\d{3})/)?.[1]);
  if (status === 404 || status === 410) return new MenuDiscoveryError(PAGE_GONE, { cause: error });
  if (status >= 400 && status < 500) return new MenuDiscoveryError(NOT_ALLOWED, { cause: error });
  if (/too large/.test(message)) return new MenuDiscoveryError(TOO_LARGE, { cause: error });
  // Addresses that do not exist or are not allowed already have their own words.
  if (/address|Only public/.test(message)) return new MenuDiscoveryError(message, { cause: error });
  return new MenuDiscoveryError(NOT_OPENED, { cause: error });
}

/** A small server that was busy or slow often answers the second time; a refusal or a wrong address does not change. */
const RETRY_MS = 300;
function isPassing(error: unknown): boolean {
  if (!(error instanceof Error)) return false;
  return /website returned 5\d\d/.test(error.message) || /fetch failed|terminated/.test(error.message) || error.name === "TimeoutError";
}

/** The page that some hosts show to programs while they decide whether to let them in. */
const CHECKPOINT = /request is being verified|checking your browser|verify(?:ing)? (?:that )?you are (?:a )?human|enable javascript and cookies to continue/i;

/** Pages downloaded ahead of the one being read; a restaurant's website is often a small server. */
const DOWNLOADS_AHEAD = 3;
/** With this many prices, a page is a menu and not a page that talks about one. */
const MENU_PRICES = 8;
/** A search that already has a menu page stops looking for a better one after this long. */
const SEARCH_MS = 6_000;
/** "/", "/ca", "/es-es/", "/home", "/index.html". */
const FRONT_PAGE_PATH = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?(?:\/|$))?(?:home|index|inici|inicio|accueil)?(?:\.\w+)?\/?$/i;
/** Words of a link that leads to the menu, or to a part of it. */
const MENU_WORDS = /\b(menu|menus|carta|cartas|cartes|carte|speisekarte|food|eat|lunch|dinner|migdia|sopar|gastronom\w*|platos|plats|dishes|menjar|proposta|tapes|tapas|burger|burgers|pizza|pizzas|postres|desserts|drinks|bebidas|begudes|takeaway|delivery|order|pedir|pedidos?|demanar|comand[ae]s?|comida|kitchen|cuina|cocina|brunch|breakfast|entrants|starters|mains)\b/g;
const MENU_PATH = /\b(?:menu\w*|cartas?|cartes?|speisekarte|plats|platos)\b/i;
/**
 * A menu for a day, a group or children, the set lunch, or only of drinks: it is not what the place serves every day.
 * "Especialitats" are the dishes of the house, and "food and drinks" has them too.
 */
const SPECIAL_MENU = new RegExp(`(?<![\\p{L}\\p{N}])(?:${[
  "nadal", "navidad", "navide[ñn]\\p{L}*", "nochebuena", "nochevieja", "christmas", "xmas", "festive", "nye", "new years?",
  "cap d\\W?any", "fin de a[ñn]o", "a[ñn]o nuevo", "sant esteve", "san(?:t)? valent[ií]n?", "valentine\\p{L}*",
  "specials?", "especials?", "especiales", "grups", "grupos", "groups?", "events?", "eventos?", "esdeveniments?",
  "bodas?", "casaments?", "weddings?", "celebraci\\p{L}*", "c[aá]t[eè]r\\p{L}*", "empres(?:a|es?|as)", "corporat\\p{L}*", "oficinas?",
  "kids?", "children", "infantil\\p{L}*", "ni[ñn]os", "nens", "gift", "regal(?:s|a|os?)?", "degustaci[oó]n?", "tasting",
].join("|")})(?![\\p{L}\\p{N}])`, "iu");
/** The set lunch, but not a menu of lunch and dinner. */
const SET_LUNCH = /(?<![\p{L}\p{N}])(?:migdia|mediod[ií]a|del d[ií]a|diari|diario|lunch)(?![\p{L}\p{N}])/iu;
const OTHER_MEALS = /(?<![\p{L}\p{N}])(?:nit|sopars?|noche|cenas?|dinner|evening|supper|brunch|breakfast|desayunos?|esmorzars?|all day)(?![\p{L}\p{N}])/iu;
const ONLY_DRINKS = /(?<![a-z])(?:vins?|vinos?|wines?|wine ?list|drinks?|bebidas?|begud[ae]s?|cocktails?|c[oò]cteles?|c[oò]ctels?)(?![a-z])/i;
const FOOD = /(?<![a-z])(?:foods?|comidas?|menjars?|plats|platos|eat|dishes)(?![a-z])/i;

/** Papers and frames that many websites have, and that are never the menu. */
const LEGAL_PAPER = /(?<![a-z])(?:legal|privac\w*|privad\w*|cookies?|terms|condici\w*|gdpr|rgpd|impressum|datenschutz)(?![a-z])/i;
const NOT_A_MENU_FRAME = /(?:^|\.)(?:googletagmanager\.com|doubleclick\.net|youtube(?:-nocookie)?\.com|vimeo\.com|facebook\.com|instagram\.com|spotify\.com)$/i;

/** Pages that only have a list of somebody's links, among those of other people and of the service itself. */
const LINK_PAGE = /(?:^|\.)(?:linktr\.ee|beacons\.ai|taplink\.\w+|lnk\.bio|bio\.link|bio\.site)$/i;
/** "/our-menu", and not "/news/a-note-on-our-winter-menu". */
const isMenuAddress = (url: URL) => MENU_PATH.test(url.pathname) && (url.pathname.replace(/\/$/, "").split("/").at(-1) ?? "").split(/[-_]/).length <= 3;
const isLinkPage = (url: URL) => LINK_PAGE.test(url.hostname);

/** What the address of a link says of the menu it leads to and, for a PDF, whose name can be a number, its own words. */
export function isSpecialMenu(url: URL, label = ""): boolean {
  let path = url.pathname;
  try {
    path = decodeURIComponent(path);
  } catch {
    // An address that is not well written is read as it is.
  }
  // A link says it too: «Catering» or «Dinars d'empresa» can lead to a page whose address says nothing.
  const words = `${path} ${label}`.replace(/[-_+./]+/g, " ");
  return SPECIAL_MENU.test(words) || (SET_LUNCH.test(words) && !OTHER_MEALS.test(words)) || (ONLY_DRINKS.test(words) && !FOOD.test(words));
}

/** What a picture of a menu adds to a page without prices. A page with prices is still preferred. */
const MENU_IMAGE_SCORE = 40;
const MAX_MENU_IMAGES = 4;
/** A menu given as numbered pages needs all of them, and three in a row are not there by chance. */
const MAX_NUMBERED_PAGES = 10;
const MIN_NUMBERED_PAGES = 3;
/** Smaller pictures are icons and thumbnails, where nothing can be read. */
const MIN_IMAGE_BYTES = 30_000;
/** Gemini takes 20 MB in one question, and files grow by a third on the way. */
const MAX_IMAGES_BYTES = 14_000_000;
/** The longest text of a menu that is read. */
const MAX_TEXT = 120_000;

export class WebsiteMenuDiscoverer implements MenuDiscoverer {
  async discover(websiteUrl: string): Promise<DiscoveredMenu> {
    // OpenStreetMap separates several websites with ";".
    const first = websiteUrl.trim().split(/;\s*(?=https?:)/i)[0]!;
    const raw = !/^https?:\/\//i.test(first) ? `https://${first}` : first;
    const address = new URL(raw);
    const homepage = await inCatalan(await downloadPublicUrl(address)
      .catch(async (error: unknown) => {
        if (!isPassing(error)) throw error;
        await new Promise((resolve) => setTimeout(resolve, RETRY_MS));
        return downloadPublicUrl(address);
      })
      .catch((error: unknown) => {
        throw readableError(error);
      }));
    if (homepage.mimetype === "application/pdf") {
      return pdfUpload(homepage.url, homepage.buffer);
    }
    if (!homepage.mimetype.includes("html")) {
      throw new MenuDiscoveryError("The restaurant website did not return an HTML page or PDF menu.");
    }

    const html = homepage.buffer.toString("utf8");
    const homepageText = extractVisibleText(html);
    if (homepageText.length < 1_000 && CHECKPOINT.test(homepageText)) throw new MenuDiscoveryError(NOT_ALLOWED);
    const homepageScore = scoreMenuText(homepageText);

    // Special menus are for when there is nothing else, unless one is what was asked for.
    const wantsSpecial = isSpecialMenu(homepage.url);
    const linksOf = (page: DownloadedPage, insideSpecial = false) => {
      const found = extractMenuLinks(page.buffer.toString("utf8"), page.url);
      const isSpecial = ({ url, special }: MenuLink) => !wantsSpecial && (special || (insideSpecial && isPdfPath(url)));
      return { usual: found.filter((link) => !isSpecial(link)).map(({ url }) => url), special: found.filter(isSpecial).map(({ url }) => url) };
    };
    const { usual: discoveredLinks, special: specialLinks } = linksOf(homepage);
    // Someone who gives a page inside a site means that page: following its links could end in
    // another restaurant's menu on the same portal. From a front page, the site's own menu page
    // is preferred, because the front page often shows only a few dishes.
    const linksToMenu = discoveredLinks.some((link) => link.host === homepage.url.host && MENU_PATH.test(link.pathname));
    if (
      FRONT_PAGE_PATH.test(homepage.url.pathname)
        ? countPrices(homepageText) >= MENU_PRICES && !linksToMenu
        : homepageScore >= 10 && !isLinkPage(homepage.url)
    ) {
      const openingHours = extractOpeningHoursFromHtml(html);
      const own = FRONT_PAGE_PATH.test(homepage.url.pathname) ? undefined : await ownMenuOf(homepage, homepageText, discoveredLinks);
      return { ...(own ?? (await menuPage(homepage, homepageText))), openingHours };
    }

    const pages: DownloadedPage[] = [];
    const guesses = new Set<string>();
    const prospectivePaths = [
      "/la-carta",
      "/carta",
      "/menu",
      "/menus",
      "/la-carte",
      "/plats",
      "/platos",
      "/food",
      "/food-menu",
      "/our-menu",
      "/menjar",
    ];
    for (const path of isLinkPage(homepage.url) ? [] : prospectivePaths) {
      try {
        const prospectiveUrl = new URL(path, homepage.url);
        if (!discoveredLinks.some((l) => l.pathname.toLowerCase() === prospectiveUrl.pathname.toLowerCase())) {
          discoveredLinks.push(prospectiveUrl);
          guesses.add(prospectiveUrl.toString());
        }
      } catch {}
    }

    const queue: Array<{ url: URL; depth: number; special?: boolean }> = [
      ...discoveredLinks.slice(0, 12).map((url) => ({ url, depth: 1 })),
      ...specialLinks.slice(0, 2).map((url) => ({ url, depth: 1, special: true })),
    ];
    const visited = new Set([homepage.url.toString()]);
    let bestCandidate: { page: DownloadedPage; text: string; score: number; pictures: number } | undefined;

    // Pages are judged one by one, in order, but the next few are already downloading:
    // most guesses are 404s, and waiting for each in turn took most of the search.
    const downloads = new Map<string, Promise<DownloadedPage>>();
    const download = (url: URL) => {
      const key = url.toString();
      let page = downloads.get(key);
      if (!page) {
        page = downloadPublicUrl(url);
        page.catch(() => {});
        downloads.set(key, page);
      }
      return page;
    };

    const deadline = Date.now() + SEARCH_MS;
    while (queue.length > 0 && visited.size <= 16) {
      if (bestCandidate && Date.now() > deadline) break;
      const candidate = queue.shift();
      if (!candidate || visited.has(candidate.url.toString())) continue;
      // Some menus have no prices: with one of those, guessing addresses is not worth the wait.
      const hasMenuPage = bestCandidate && bestCandidate.score >= 10 && MENU_PATH.test(bestCandidate.page.url.pathname);
      if (hasMenuPage && guesses.has(candidate.url.toString())) break;
      if (candidate.special && Math.max(bestCandidate?.score ?? 0, homepageScore) >= 10) break;
      visited.add(candidate.url.toString());
      try {
        const current = download(candidate.url);
        for (const upcoming of queue.slice(0, DOWNLOADS_AHEAD)) void download(upcoming.url).catch(() => {});
        const page = await current;
        if (page.mimetype === "application/pdf") return pdfUpload(page.url, page.buffer);
        if (page.mimetype.includes("html") && isLinkPage(page.url)) {
          queue.unshift(...linksOf(page).usual.slice(0, 8).map((url) => ({ url, depth: 2 })));
        } else if (page.mimetype.includes("html")) {
          pages.push(page);
          const pageText = extractVisibleText(page.buffer.toString("utf8"));
          const pictures = pictureScore(page, pageText);
          const pageScore = scoreMenuText(pageText) + pictures;
          // Photos of dishes can be called "menu" too: against prices, pictures count for nothing.
          if (bestCandidate && countPrices(pageText) >= MENU_PRICES) bestCandidate.score -= bestCandidate.pictures;
          // Between similar pages, the one whose address says it is the menu.
          const rank = (score: number, url: URL) => score + (MENU_PATH.test(url.pathname) ? 10 : 0);
          if (!bestCandidate || rank(pageScore, page.url) > rank(bestCandidate.score, bestCandidate.page.url)) {
            bestCandidate = { page, text: pageText, score: pageScore, pictures };
          }
          if (countPrices(pageText) >= MENU_PRICES) break;
          if (candidate.depth < 2) {
            const nested = linksOf(page, candidate.special);
            const depth = candidate.depth + 1;
            // Prioritize links discovered from real pages over blind prospective guesses
            queue.unshift(...nested.usual.slice(0, 8).map((url) => ({ url, depth })));
            queue.push(...nested.special.slice(0, 2).map((url) => ({ url, depth, special: true })));
          }
        }
      } catch {
        // One broken menu link should not stop the other candidates.
      }
    }

    const htmlPages = [homepage, ...pages];

    let discoveredHours: string | undefined;
    for (const p of htmlPages) {
      const hours = extractOpeningHoursFromHtml(p.buffer.toString("utf8"));
      if (hours) {
        discoveredHours = hours;
        break;
      }
    }

    const hasPrices = bestCandidate !== undefined && countPrices(bestCandidate.text) >= MENU_PRICES;
    const homepageTotal = isLinkPage(homepage.url) ? 0 : homepageScore + (hasPrices ? 0 : pictureScore(homepage, homepageText));
    // Some menus have no prices: a longer page whose address says that it is the menu, before the front page.
    const isTheMenu = bestCandidate !== undefined && countPrices(homepageText) < MENU_PRICES && bestCandidate.score >= 10 &&
      isMenuAddress(bestCandidate.page.url) && bestCandidate.text.length > homepageText.length;
    const best = bestCandidate && (isTheMenu || bestCandidate.score >= homepageTotal)
      ? bestCandidate
      : { page: homepage, text: homepageText, score: homepageTotal };

    if (!best || (best.text.length < 80 && best.score < 5) || best.score < 1) {
      throw new MenuDiscoveryError(
        "No readable menu page or PDF was found on the restaurant website. Upload the menu instead.",
      );
    }
    const page = await inCatalan(best.page);
    const text = page === best.page ? best.text : extractVisibleText(page.buffer.toString("utf8"));
    return { ...(await menuPage(page, text)), openingHours: discoveredHours };
  }
}

const IN_CATALAN = /^(?:ca|cat|catal[aà]n?)$/i;
/** "carta-cat.pdf", "/ca/carta", "Carta en català". */
const CATALAN_LINK = /(?:^|[^\p{L}\p{N}])(?:ca|cat|catal[aà]n?)(?![\p{L}\p{N}])/iu;

/** The address of the same page in Catalan, when it says that there is one. */
function catalanVersion(page: DownloadedPage): URL | undefined {
  const html = page.buffer.toString("utf8");
  const links = [
    ...openTags(html, ["link"]).map((openTag) => ({ openTag, label: "" })),
    ...htmlElements(html, ["a"]).map(({ openTag, content }) => ({ openTag, label: stripTags(content) })),
  ];
  for (const { openTag, label } of links) {
    const href = attribute(openTag, "href");
    if (!href || !(/^ca\b/i.test(attribute(openTag, "hreflang") ?? "") || IN_CATALAN.test(label))) continue;
    try {
      const url = new URL(decodeEntities(href), page.url);
      url.hash = "";
      if (!/^https?:$/.test(url.protocol) || !isSameSite(url, page.url)) continue;
      return url.toString() === page.url.toString() ? undefined : url;
    } catch {
      // Another link may be well written.
    }
  }
  return undefined;
}

/** The page in Catalan, when the website has it with as much of the menu as this one. */
async function inCatalan(page: DownloadedPage): Promise<DownloadedPage> {
  const url = page.mimetype.includes("html") ? catalanVersion(page) : undefined;
  if (!url) return page;
  try {
    const other = await downloadPublicUrl(url);
    if (!other.mimetype.includes("html")) return page;
    const [text, otherText] = [page, other].map(({ buffer }) => extractVisibleText(buffer.toString("utf8"))) as [string, string];
    const bothFront = FRONT_PAGE_PATH.test(page.url.pathname) && FRONT_PAGE_PATH.test(other.url.pathname);
    const asMuch = countPrices(otherText) >= countPrices(text) * 0.7 && scoreMenuText(otherText) >= scoreMenuText(text) * 0.7;
    // A link to the other language often goes to its front page: from the page of the menu, that is not the menu.
    return asMuch && (bothFront || !FRONT_PAGE_PATH.test(other.url.pathname)) ? other : page;
  } catch {
    return page;
  }
}

const pictureScore = (page: DownloadedPage, text: string) =>
  countPrices(text) < MENU_PRICES && menuImageUrls(page).length > 0 ? MENU_IMAGE_SCORE : 0;

/** The text of a page and, when it has no dishes with prices, the pictures of the menu it shows. */
async function menuPage(page: DownloadedPage, text: string): Promise<DiscoveredMenu> {
  const images = countPrices(text) < MENU_PRICES ? await downloadMenuImages(page) : [];
  const { texts, incomplete } = await menuSections(page, text);
  return {
    upload: {
      filename: "restaurant-menu.txt",
      mimetype: "text/plain",
      buffer: Buffer.from(`Source: ${page.url.toString()}\n\n${[text, ...texts].join("\n\n")}`, "utf8"),
    },
    ...(images.length > 0 && { images }),
    ...(incomplete && { incomplete }),
    sourceUrl: page.url.toString(),
  };
}

/** More pages than these are the pages of each dish, or of each restaurant. */
const MAX_SECTIONS = 12;
const SECTION_PRICES = 3;
const LANGUAGE = /^[a-z]{2}(?:[-_][a-z]{2})?$/i;

/** The other sections of a menu that has a page for each: "/carta.html" and, right below it, "/carta/paelles.html". */
async function menuSections(page: DownloadedPage, text: string): Promise<{ texts: string[]; incomplete: boolean }> {
  const nothing = { texts: [], incomplete: false };
  const base = page.url.pathname.replace(/\.\w+$|\/$/, "");
  if (!MENU_PATH.test(base)) return nothing;
  const html = page.buffer.toString("utf8");
  const sections = new Map<string, URL>();
  for (const link of htmlElements(html, ["a"])) {
    try {
      const url = new URL(decodeEntities(attribute(link.openTag, "href") ?? ""), baseOf(html, page.url));
      url.hash = "";
      url.search = "";
      const name = url.pathname.startsWith(`${base}/`) ? url.pathname.slice(base.length + 1).replace(/\/$/, "") : "";
      if (!isSameSite(url, page.url) || !name || name.includes("/") || LANGUAGE.test(name) || /\.(?:pdf|jpe?g|png|webp)$/i.test(name)) continue;
      if (isSpecialMenu(url) || NOT_THE_DISHES.test(name) || LEGAL_PAPER.test(name)) continue;
      sections.set(url.pathname, url);
    } catch {
      // Ignore malformed links.
    }
  }
  if (sections.size < 2 || sections.size > MAX_SECTIONS) return nothing;
  const queue = [...sections.values()];
  const found: Array<{ text: string } | undefined> = [];
  let next = 0;
  await Promise.all(Array.from({ length: DOWNLOADS_AHEAD }, async () => {
    while (next < queue.length) {
      const index = next++;
      found[index] = await downloadPublicUrl(queue[index]!)
        .then(({ mimetype, buffer }) => ({ text: mimetype.includes("html") ? extractVisibleText(buffer.toString("utf8")) : "" }))
        .catch(() => undefined);
    }
  }));
  const texts: string[] = [];
  // The first section is often the page itself.
  const seen = new Set(text.split("\n").map((line) => line.trim()));
  let length = text.length;
  let tooLong = false;
  for (const section of found) {
    if (!section || countPrices(section.text) < SECTION_PRICES) continue;
    const lines = section.text.split("\n").map((line) => line.trim());
    if (lines.filter((line) => !seen.has(line)).length < SECTION_PRICES) continue;
    length += section.text.length;
    if (length > MAX_TEXT) {
      tooLong = true;
      break;
    }
    texts.push(section.text);
    lines.forEach((line) => seen.add(line));
  }
  return { texts, incomplete: tooLong || found.some((section) => !section) };
}

/** The address that the links of a page start from. */
function baseOf(html: string, page: URL): URL {
  const base = openTags(html, ["base"]).map((tag) => attribute(tag, "href")).find(Boolean);
  try {
    return base ? new URL(decodeEntities(base), page) : page;
  } catch {
    return page;
  }
}

/**
 * The whole menu of a page inside a site, when the page only introduces it: the menu page right below it
 * ("/biocenter" and "/biocenter/menu") or, if the page has no prices, the site's own PDF of the menu.
 * Nothing else is followed from here: in a portal, the other links lead to other restaurants.
 */
async function ownMenuOf(page: DownloadedPage, text: string, links: URL[]): Promise<DiscoveredMenu | undefined> {
  const base = page.url.pathname.replace(/\/$/, "");
  const prices = countPrices(text);
  const own = links.filter((link) => {
    if (!isSameSite(link, page.url)) return false;
    if (link.pathname.startsWith(`${base}/`)) return MENU_PATH.test(link.pathname.slice(base.length));
    return prices < MENU_PRICES && isPdfPath(link) && MENU_PATH.test(fileName(link)) && !NOT_THE_DISHES.test(fileName(link));
  });
  for (const link of own.slice(0, 2)) {
    try {
      const found = await downloadPublicUrl(link);
      if (found.mimetype === "application/pdf") return pdfUpload(found.url, found.buffer);
      const foundText = found.mimetype.includes("html") ? extractVisibleText(found.buffer.toString("utf8")) : "";
      if (countPrices(foundText) >= Math.max(MENU_PRICES, prices)) return await menuPage(found, foundText);
    } catch {
      // The page that was given is still there.
    }
  }
  return undefined;
}

/** "carta-alergenos.pdf" or "carta-vins.pdf" are not what can be eaten. */
const NOT_THE_DISHES = /al[·.]?l?[eèé]rg|allerg|\b(?:vins?|vinos?|wines?|drinks?|bebidas?|begudes|cocktails?|c[oò]cteles?|c[oò]ctels?)\b/i;

const isPdfPath = (url: URL) => url.pathname.toLowerCase().endsWith(".pdf");

/** The last part of an address, readable: "CARTA+CF+ESP.jpg" is "CARTA CF ESP.jpg". */
function fileName(url: URL): string {
  const name = url.pathname.split("/").pop() ?? "";
  try {
    return decodeURIComponent(name).replace(/[+_]/g, " ");
  } catch {
    return name;
  }
}

/** "Cafeteria-menu.png" or "menu-en.jpg", and not the icon that opens the site's own menu. */
const MENU_IMAGE_NAME = /(?:^|[^a-zà-ÿ])(?:men[uú]s?|cartas?|cartes?|speisekarte|menukort)(?![a-zà-ÿ])/i;
/** "1.-Starter.png" or "2-tapas.jpg", and not "2024-terrassa.jpg" nor "3.jpg". */
const NUMBERED_PAGE = /^(\d{1,2})[ .)-]+[a-zà-ÿ]{3}/i;
const PAGE_FURNITURE = /icon|logo|close|open|button|toggle|hamburger|background|banner|header/i;

/**
 * The pictures of a page whose file name says that they are the menu, the largest version of each.
 * On a menu page, a numbered series goes first: it is the menu page by page, named after what each one has.
 */
export function menuImageUrls(page: Pick<DownloadedPage, "url" | "buffer">): URL[] {
  const html = page.buffer.toString("utf8");
  const sources: string[] = [];
  for (const tag of openTags(html, ["img"])) {
    const widest = (attribute(tag, "srcset") ?? attribute(tag, "data-srcset") ?? "")
      .split(/,\s+/)
      .map((entry) => entry.trim().match(/^(\S+)\s+(\d+)w$/))
      .filter((entry) => entry !== null)
      .sort((a, b) => Number(b[2]) - Number(a[2]))[0]?.[1];
    const source = widest ?? attribute(tag, "data-src") ?? attribute(tag, "data-lazy-src") ?? attribute(tag, "src");
    if (source) sources.push(source);
  }
  for (const tag of openTags(html, ["a"])) {
    const href = attribute(tag, "href");
    if (href) sources.push(href);
  }
  const found = new Map<string, URL>();
  const numbered = new Map<string, { url: URL; number: number }>();
  for (const source of sources) {
    try {
      const url = new URL(decodeEntities(source), page.url);
      const name = fileName(url);
      if (!/^https?:$/.test(url.protocol) || !/\.(?:jpe?g|png|webp)$/i.test(name)) continue;
      const number = Number(name.match(NUMBERED_PAGE)?.[1] ?? Number.NaN);
      const isMenu = MENU_IMAGE_NAME.test(name);
      if ((!isMenu && Number.isNaN(number)) || PAGE_FURNITURE.test(name)) continue;
      // WordPress writes the size of a reduced copy in its name.
      const [, width, height] = name.match(/-(\d+)x(\d+)\.\w+$/) ?? [];
      if (width && Math.min(Number(width), Number(height)) < 600) continue;
      // The same picture for phones and computers, or in another size.
      const key = name.toLowerCase().replace(/\.\w+$|-\d+x\d+|-scaled|mobile|desktop/g, "");
      if (isMenu && !found.has(key)) found.set(key, url);
      if (!Number.isNaN(number) && !numbered.has(key)) numbered.set(key, { url, number });
    } catch {
      // Ignore malformed addresses.
    }
  }
  const pages = [...numbered.values()].sort((a, b) => a.number - b.number);
  const inARow = pages.every(({ number }, index) => index === 0 || number === pages[index - 1]!.number + 1);
  if (pages.length >= MIN_NUMBERED_PAGES && inARow && MENU_PATH.test(page.url.pathname)) {
    return pages.slice(0, MAX_NUMBERED_PAGES).map(({ url }) => url);
  }
  return [...found.values()].slice(0, MAX_MENU_IMAGES);
}

async function downloadMenuImages(page: DownloadedPage): Promise<MenuFile[]> {
  const downloads = await Promise.allSettled(menuImageUrls(page).map((url) => downloadPublicUrl(url)));
  let total = 0;
  return downloads.flatMap((download) => {
    if (download.status === "rejected") return [];
    const { url, mimetype, buffer } = download.value;
    if (!/^image\/(?:jpeg|png|webp)$/.test(mimetype) || buffer.length < MIN_IMAGE_BYTES) return [];
    if (total + buffer.length > MAX_IMAGES_BYTES) return [];
    total += buffer.length;
    return [{ filename: fileName(url), mimetype, buffer }];
  });
}

interface DownloadedPage {
  url: URL;
  mimetype: string;
  buffer: Buffer;
}

/** The target of a `<meta http-equiv="refresh" content="0;url=...">` page, if that is all it is. */
export function metaRefreshTarget(html: string, base: URL): URL | undefined {
  if (html.length > 4_000) return undefined;
  const tag = openTags(html, ["meta"]).find((meta) => /http-equiv=["']?refresh\b/i.test(meta));
  const target = tag?.match(/content=["']\s*\d+\s*;\s*url\s*=\s*['"]?([^'">\s]+)/i)?.[1];
  if (!target) return undefined;
  try {
    const url = new URL(target, base);
    return /^https?:$/.test(url.protocol) && url.href !== base.href ? url : undefined;
  } catch {
    return undefined;
  }
}

export async function downloadPublicUrl(initialUrl: URL): Promise<DownloadedPage> {
  let url = initialUrl;
  for (let redirects = 0; redirects <= 3; redirects += 1) {
    url = await assertPublicUrl(url);
    const response = await fetch(url, {
      dispatcher: safeMenuAgent,
      redirect: "manual",
      headers: {
        "User-Agent":
          process.env.MENU_CRAWLER_USER_AGENT ??
          "VeganTools/0.1 (https://nilsduran.github.io)",
        Accept: "text/html,application/pdf;q=0.9",
      },
      signal: AbortSignal.timeout(8_000),
    } as RequestInit & { dispatcher?: unknown });
    if (response.status >= 300 && response.status < 400) {
      const location = response.headers.get("location");
      if (!location) throw new Error("The restaurant website returned an invalid redirect.");
      url = new URL(location, url);
      continue;
    }
    if (!response.ok) throw new Error(`The restaurant website returned ${response.status}.`);
    const mimetype = response.headers.get("content-type")?.split(";")[0]?.trim().toLowerCase() ?? "";
    // Shop product pages are heavy (an Amazon one is about 2.3 MB of HTML).
    const maximum = mimetype === "application/pdf" ? 20 * 1024 * 1024 : 5 * 1024 * 1024;
    const declaredSize = Number(response.headers.get("content-length") ?? "0");
    if (declaredSize > maximum) throw new Error("The discovered menu is too large.");
    const buffer = await readAtMost(response, maximum);
    // Some sites redirect with a small page instead of an HTTP status (pos.do).
    const refresh = mimetype.includes("html") ? metaRefreshTarget(buffer.toString("utf8"), url) : undefined;
    if (refresh) {
      url = refresh;
      continue;
    }
    return { url, mimetype, buffer };
  }
  throw new Error("The restaurant website redirected too many times.");
}

/** Stops the download at the limit: a server need not declare (or may lie about) its size. */
export async function readAtMost(response: Response, maximum: number): Promise<Buffer> {
  const chunks: Uint8Array[] = [];
  let size = 0;
  for await (const chunk of (response.body ?? []) as AsyncIterable<Uint8Array>) {
    size += chunk.byteLength;
    if (size > maximum) throw new Error("The discovered menu is too large.");
    chunks.push(chunk);
  }
  return Buffer.concat(chunks);
}

async function assertPublicUrl(url: URL): Promise<URL> {
  if (!["http:", "https:"].includes(url.protocol) || url.username || url.password) {
    throw new Error("Only public HTTP or HTTPS restaurant websites are supported.");
  }
  let hostname = url.hostname.toLowerCase();
  if (hostname === "localhost" || hostname.endsWith(".local")) {
    throw new Error("Local network addresses are not allowed.");
  }
  let addresses;
  try {
    addresses = await lookup(hostname, { all: true });
  } catch {
    const toggled = hostname.startsWith("www.") ? hostname.slice(4) : `www.${hostname}`;
    try {
      addresses = await lookup(toggled, { all: true });
      const nextUrl = new URL(url.toString());
      nextUrl.hostname = toggled;
      url = nextUrl;
      hostname = toggled;
    } catch {
      throw new Error(
        "That website address could not be reached. Try the official website or upload menu photos.",
      );
    }
  }
  if (addresses.length === 0 || addresses.some(({ address }) => isPrivateAddress(address))) {
    throw new Error("The restaurant website does not resolve to a public address.");
  }
  return url;
}

function isPrivateAddress(address: string) {
  const normalized = address.toLowerCase();
  if (normalized.startsWith("::ffff:")) {
    return isPrivateAddress(normalized.slice("::ffff:".length));
  }
  if (isIP(address) === 4) {
    const [a = 0, b = 0] = address.split(".").map(Number);
    return (
      a === 0 || a === 10 || a === 127 ||
      (a === 100 && b >= 64 && b <= 127) ||
      (a === 169 && b === 254) ||
      (a === 172 && b >= 16 && b <= 31) ||
      (a === 192 && b === 168) ||
      (a === 198 && (b === 18 || b === 19)) ||
      a >= 224
    );
  }
  return (
    normalized === "::" ||
    normalized === "::1" ||
    normalized.startsWith("fc") ||
    normalized.startsWith("fd") ||
    normalized.startsWith("fe8") ||
    normalized.startsWith("fe9") ||
    normalized.startsWith("fea") ||
    normalized.startsWith("feb") ||
    normalized.startsWith("2001:db8:")
  );
}

/** The same host, with or without "www.", or a subdomain of it (menu.example.com). */
function isSameSite(url: URL, base: URL) {
  const [host, home] = [url, base].map(({ hostname }) => hostname.toLowerCase().replace(/^www\./, "")) as [string, string];
  return host === home || host.endsWith(`.${home}`) || home.endsWith(`.${host}`);
}

interface MenuLink {
  url: URL;
  score: number;
  special: boolean;
}

function extractMenuLinks(html: string, baseUrl: URL): MenuLink[] {
  const links: MenuLink[] = [];
  const base = baseOf(html, baseUrl);
  const fromLinkPage = isLinkPage(baseUrl);
  const addLink = (rawUrl: string, label: string, baseScore = 0, isEmbedded = false) => {
    try {
      const url = new URL(decodeEntities(rawUrl), base);
      if (!["http:", "https:"].includes(url.protocol)) return;
      if (fromLinkPage && isLinkPage(url)) return;
      const haystack = `${url.pathname} ${url.search} ${label}`.toLowerCase();
      const keywordMatches = haystack.match(MENU_WORDS)?.length ?? 0;
      const isPdf = url.pathname.toLowerCase().endsWith(".pdf");
      const isExternalPlatform = url.pathname !== "/" && (
        url.hostname.includes("canva.com") ||
        url.hostname.includes("drive.google.com") ||
        isLinkPage(url) ||
        url.hostname.includes("qrmenu") ||
        url.hostname.includes("qr-menu") ||
        url.hostname.includes("imenupro.com") ||
        url.hostname.includes("menudigital"));
      if (keywordMatches === 0 && !isPdf && !isExternalPlatform) return;
      if (isPdf ? LEGAL_PAPER.test(fileName(url)) : NOT_A_MENU_FRAME.test(url.hostname)) return;
      // A link to another website is somebody else's page: a review, a gift shop, a list of places.
      // In a page of links they all lead to other websites, and the ones for the menu say so.
      const isAllowed = fromLinkPage ? MENU_PATH.test(url.pathname) || MENU_PATH.test(label) : isEmbedded || isSameSite(url, baseUrl);
      if (!isPdf && !isExternalPlatform && !isAllowed) return;
      links.push({
        url,
        score: baseScore + keywordMatches * 5 + (isPdf ? 30 : 0) + (isExternalPlatform ? 25 : 0) +
          (MENU_PATH.test(url.pathname) ? 20 : 0) +
          // Among the same menu in several languages, the one in Catalan.
          (CATALAN_LINK.test(haystack) ? 4 : 0),
        special: isSpecialMenu(url, label),
      });
    } catch {
      // Ignore malformed links.
    }
  };

  for (const link of htmlElements(html, ["a"])) {
    const href = attribute(link.openTag, "href");
    if (href && !href.includes("#")) addLink(href, stripTags(link.content), 2);
  }
  // The rest of a page of links is about the service, not about the restaurant.
  if (fromLinkPage) return sortedLinks(links);
  for (const tag of openTags(html, ["iframe", "embed", "object"])) {
    const source = attribute(tag, "src") ?? attribute(tag, "data");
    if (source) addLink(source, "embedded menu", 10, true);
  }
  for (const match of html.matchAll(/(?:href|src|data)\s*=\s*["']([^"']+)["']/gi)) {
    if (/\.pdf(?:\?|$)/i.test(match[1] ?? "")) addLink(match[1] ?? "", "pdf menu", 15);
  }

  // Links inside scripts/JSON (SPAs, modern frameworks)
  const scriptLinkPattern = /"(?:href|url|path|link|slug)"\s*:\s*"([^"]+)"/gi;
  for (const match of html.matchAll(scriptLinkPattern)) {
    const raw = (match[1] ?? "").replace(/\\\//g, "/");
    // A word alone is the name of anything: on "/menus/", the "necessary" of a cookie notice would be "/menus/necessary".
    if (!raw.includes("/") && !/\.pdf$/i.test(raw) && !raw.toLowerCase().match(MENU_WORDS)) continue;
    addLink(raw, "script link", 5);
  }

  return sortedLinks(links);
}

function sortedLinks(links: MenuLink[]): MenuLink[] {
  // The same address can be there several times, and only one of them say that it is a special menu.
  const special = new Set(links.filter((link) => link.special).map(({ url }) => url.toString()));
  return [...new Map(
    links
      .sort((a, b) => b.score - a.score)
      .map((entry) => [entry.url.toString(), { ...entry, special: special.has(entry.url.toString()) }]),
  ).values()];
}

export function extractVisibleText(html: string) {
  const strippedText = decodeEntities(
    removeElements(html, ["script", "style", "svg", "noscript", "template"])
      .replace(/<(br|\/p|\/li|\/div|\/h[1-6]|\/tr)>/gi, "\n")
      .replace(/<[^<>]+>/g, " "),
  );

  // Extract text from embedded scripts (e.g. JSON state in SPAs, Handlebars, Next.js __NEXT_DATA__, Nuxt, schema.org)
  const scriptChunks: string[] = [];
  for (const { content } of htmlElements(html, ["script"])) {
    if (!content || content.length < 50) continue;
    const products = productLines(content, strippedText);
    scriptChunks.push(...products);
    if (
      /(?:menu|carta|plat|food|dish|primer|segund|postre|arroc|paella|tapas|starters|mains|desserts|handlebarOptions|__NEXT_DATA__|__NUXT__|schema\.org)/i.test(
        content,
      )
    ) {
      // The closing quote is optional in the pattern so an unterminated string is
      // consumed once instead of being retried from every quote inside it.
      const strRegex = /"((?:[^"\\]|\\[\s\S])*)("|\\?$)|'((?:[^'\\]|\\[\s\S])*)('|\\?$)/g;
      for (const sm of content.matchAll(strRegex)) {
        if (!sm[2] && !sm[4]) continue;
        let str = sm[1] ?? sm[3] ?? "";
        if (str.length < 5) continue;
        // With the products already written whole, their prices alone say nothing.
        if (products.length > 0 && isOnlyPrice(str)) continue;
        if (str.startsWith("http://") || str.startsWith("https://") || str.startsWith("data:")) {
          continue;
        }
        str = decodeEntities(
          unescapeUnicode(
            str
              .replace(/\\n/g, "\n")
              .replace(/\\t/g, " ")
              .replace(/\\"/g, '"')
              .replace(/\\'/g, "'")
              .replace(/\\\//g, "/"),
          ),
        );
        if (/<(?:p|li|h[1-6]|div|span|b|strong|u|br)\b/i.test(str)) {
          const cleanFragment = str
            .replace(/<(br|\/p|\/li|\/div|\/h[1-6]|\/tr)>/gi, "\n")
            .replace(/<[^<>]+>/g, " ");
          scriptChunks.push(cleanFragment);
        } else if (
          /(?:€|\b\d+[,.]\d{2}\b|arroces|primeros|segundos|postres|paella|bacalao|pulpo|carpaccio|crema|ensalada|tapas)/i.test(
            str,
          )
        ) {
          scriptChunks.push(str);
        }
      }
    }
  }

  return (strippedText + "\n" + scriptChunks.filter((chunk) => !isMachineText(chunk)).join("\n"))
    .replace(/[ \t]+/g, " ")
    .replace(/\n\s*\n+/g, "\n")
    .trim()
    .slice(0, MAX_TEXT);
}

const isOnlyPrice = (text: string) => /^[€£$\s]*\d{1,3}(?:[.,]\d{1,2})?(?:\s|\\u20ac|&euro;|[€£$]|eur)*$/i.test(text);

/** A text, or the first one of a list or of an object with one for each language. */
function firstText(value: unknown): string {
  if (typeof value === "string") return stripTags(value);
  if (value && typeof value === "object") return stripTags(Object.values(value).find((item) => typeof item === "string") ?? "");
  return "";
}

/**
 * The dishes that a page keeps as data for its own scripts to draw: name, price and description
 * together, because apart nobody can tell which price is whose. Only when there are enough for a menu,
 * and not those that the page already shows: read twice, they would be there twice.
 */
function productLines(content: string, shown: string): string[] {
  if (!/^\s*[[{]/.test(content)) return [];
  const lines = new Set<string>();
  let products = 0;
  const plain = (text: string) => text.toLowerCase().replace(/\s+/g, " ").trim();
  const shownText = plain(shown);
  // The name alone is not enough: "Hummus" is also in "Hummus with bread", at another price.
  const isShown = (label: string, amount: string) => {
    const [, whole, cents = ""] = amount.match(/(\d+)(?:[.,](\d+))?/) ?? [];
    const price = new RegExp(`(?<![\\d.,])${whole}${/[1-9]/.test(cents) ? `[.,]${cents.replace(/0$/, "")}0?` : "(?:[.,]00?)?"}(?![\\d]|[.,]\\d)`);
    const name = plain(label);
    for (let at = shownText.indexOf(name); at >= 0; at = shownText.indexOf(name, at + name.length)) {
      if (price.test(shownText.slice(Math.max(0, at - 30), at + name.length + 250))) return true;
    }
    return false;
  };
  const visit = (value: unknown, depth: number) => {
    if (!value || typeof value !== "object" || depth > 40) return;
    const { name, title, price, offers, description } = value as Record<string, unknown>;
    const cost = price ?? (offers as { price?: unknown } | undefined)?.price;
    const label = firstText(name) || firstText(title);
    // A bigger number is an amount in cents, or not a dish.
    const amount = typeof cost === "number" ? (cost > 0 && cost <= 200 ? `${cost.toFixed(2)} €` : "") : firstText(cost);
    if (label && isOnlyPrice(amount)) {
      const details = firstText(description);
      products += 1;
      if (!isShown(label, amount)) lines.add(`${label} ${amount}${details ? `\n${details}` : ""}`);
      return;
    }
    for (const child of Object.values(value)) visit(child, depth + 1);
  };
  try {
    visit(JSON.parse(content), 0);
  } catch {
    return [];
  }
  return products >= MENU_PRICES ? [...lines] : [];
}

/** Links and version numbers ("^1.49.3") that scripts carry next to the texts people read. */
function isMachineText(text: string) {
  return /^\s*(?:(?:https?:)?\/\/\S+|[\^~v]?\d+(?:\.\d+){2,}\S*)\s*$/i.test(text);
}

/** "11.00 - 03.00", which without a currency is a time and not two prices. */
const OPENING_TIMES = /(?<![\d.,])(?:[01]?\d|2[0-4])\.(?:00|15|30|45)\s?h?\s*(?:[-–—]|a|to)\s*(?:[01]?\d|2[0-4])\.(?:00|15|30|45)(?![\d.,]|\s?(?:€|£|\$|eur\b))/gi;

/**
 * Amounts next to a currency, or with decimals. Not versions (1.49.3), times, dates, percentages
 * or numbers inside a link or a name.
 */
export function countPrices(text: string) {
  return text.replace(OPENING_TIMES, " ").match(
    /(?<![\w.,/])\d{1,3}(?:[.,]\d{1,2})?\s?(?:€|£|\$|eur\b)|[€£$]\s?\d{1,3}(?:[.,]\d{1,2})?(?!\d)|(?<![\w.,/^~:-])\d{1,3}[.,]\d{1,2}(?![\w/:-]|[.,]\d|\s?%)/gi,
  )?.length ?? 0;
}

function scoreMenuText(text: string) {
  const lower = text.toLowerCase();
  const menuWords = lower.match(
    /\b(?:menu|carta|starters?|mains?|desserts?|entrants?|postres?|plats?|tapas?|tapes?|platos?|burgers?|pizzas?|drinks?|bebidas?|salads?|combos?|aperitius?|segons?|primers?|pasta|arròs|arroz|sopes?|bowls?|postres|begudes?|cafès?|vins?|cerveza|cervesa|sandwich|tofu|seitan|hummus|heura|tempeh|curry|tacos?|noodles?|ramen|sushi|rolls?|falafel|wrap|smoothies?|cocktails?|breakfast|brunch|lunch|dinner)\b/g,
  )?.length ?? 0;
  return Math.min(countPrices(text), 30) * 2 + Math.min(menuWords, 15);
}

/** Only the hours that are wholly understood, as OpenStreetMap writes them: others would show an open place as closed. */
export function extractOpeningHoursFromHtml(html: string): string | undefined {
  // 1. JSON-LD structured data (schema.org/Restaurant)
  const jsonLdScripts = htmlElements(html, ["script"]).filter(
    (script) => attribute(script.openTag, "type")?.toLowerCase() === "application/ld+json",
  );
  for (const script of jsonLdScripts) {
    try {
      const data = JSON.parse(script.content.trim());
      const items = Array.isArray(data) ? data : data?.["@graph"] ? data["@graph"] : [data];
      for (const item of items) {
        const written = [item?.openingHours ?? []].flat().join("; ");
        const hours = normalizeOpeningHours(written) ?? normalizeOpeningHours(specifiedHours(item?.openingHoursSpecification));
        if (hours) return hours;
      }
    } catch {}
  }

  // 2. Microdata itemprop="openingHours", which may be one tag for each day
  let after = 0;
  const marked = openTags(html)
    .filter((tag) => attribute(tag, "itemprop")?.toLowerCase() === "openinghours")
    .map((tag) => {
      after = html.indexOf(tag, after) + tag.length;
      const next = html.indexOf("<", after);
      return (attribute(tag, "content") ?? html.slice(after, next < 0 ? after : next)).trim();
    });
  const markedHours = normalizeOpeningHours(marked.join("; "));
  if (markedHours) return markedHours;

  // 3. Common schedule block pattern. The text may go on after what is matched here, so it only
  // counts if it speaks of the whole week.
  const textPattern =
    /(?:horari[s]?|horario[s]?|opening hours|business hours)[:\s]+([A-Za-zÀ-ÿ0-9:,\s\-–—/|]{8,80})/i;
  const candidate = textPattern.exec(html)?.[1];
  return candidate && coversWholeWeek(candidate) ? normalizeOpeningHours(candidate) : undefined;
}

/** The hours of schema.org's OpeningHoursSpecification. A day that opens and closes at midnight is closed. */
function specifiedHours(specification: unknown): string {
  return [specification ?? []]
    .flat()
    .flatMap((spec: { dayOfWeek?: string | string[]; opens?: string; closes?: string }) => {
      const days = [spec.dayOfWeek ?? []].flat().map((day) => String(day).replace(/^.*\//, "")).join(",");
      if (!days || !spec.opens || !spec.closes) return [];
      const isClosed = /^00:00/.test(spec.opens) && /^00:00/.test(spec.closes);
      return `${days} ${isClosed ? "off" : `${spec.opens}-${spec.closes}`}`;
    })
    .join("; ");
}

function pdfUpload(url: URL, buffer: Buffer): DiscoveredMenu {
  return {
    upload: {
      filename: url.pathname.split("/").pop() || "restaurant-menu.pdf",
      mimetype: "application/pdf",
      buffer,
    },
    sourceUrl: url.toString(),
  };
}

function stripTags(value: string) {
  return decodeEntities(value.replace(/<[^<>]+>/g, " ")).replace(/\s+/g, " ").trim();
}

function decodeEntities(value: string) {
  return value
    .replace(/&amp;/gi, "&")
    .replace(/&quot;/gi, "\"")
    .replace(/&#39;|&apos;/gi, "'")
    .replace(/&lt;/gi, "<")
    .replace(/&gt;/gi, ">")
    .replace(/&nbsp;/gi, " ");
}

function unescapeUnicode(str: string): string {
  return str.replace(/\\u([0-9a-fA-F]{4})/g, (_, hex) =>
    String.fromCharCode(parseInt(hex, 16)),
  );
}
