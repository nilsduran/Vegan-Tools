/**
 * @file menu-discovery.ts
 * @description Automated menu crawler and asset fetcher for restaurant websites.
 * Crawls homepage links for PDF/HTML menus with built-in SSRF protection (DNS resolution validation,
 * private IP filtering) and size limits.
 */

import { lookup } from "node:dns/promises";
import { isIP } from "node:net";
import { Agent } from "undici";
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

export interface DiscoveredMenu {
  upload: {
    filename: string;
    mimetype: string;
    buffer: Buffer;
  };
  sourceUrl: string;
  openingHours?: string;
}

export interface MenuDiscoverer {
  discover(websiteUrl: string): Promise<DiscoveredMenu>;
}

/** Pages downloaded ahead of the one being read; a restaurant's website is often a small server. */
const DOWNLOADS_AHEAD = 3;
/** With this many prices, a page is a menu and not a page that talks about one. */
const MENU_PRICES = 8;
/** A search that already has a menu page stops looking for a better one after this long. */
const SEARCH_MS = 6_000;
/** "/", "/ca", "/es-es/", "/home", "/index.html". */
const FRONT_PAGE_PATH = /^\/(?:[a-z]{2}(?:[-_][a-z]{2})?|home|index|inici|inicio|accueil)?(?:\.\w+)?\/?$/i;
const MENU_PATH = /\b(?:menu\w*|carta|cartes?|speisekarte|plats|platos)\b/i;

export class WebsiteMenuDiscoverer implements MenuDiscoverer {
  async discover(websiteUrl: string): Promise<DiscoveredMenu> {
    const raw = !/^https?:\/\//i.test(websiteUrl.trim()) ? `https://${websiteUrl.trim()}` : websiteUrl.trim();
    const homepage = await downloadPublicUrl(new URL(raw));
    if (homepage.mimetype === "application/pdf") {
      return pdfUpload(homepage.url, homepage.buffer);
    }
    if (!homepage.mimetype.includes("html")) {
      throw new Error("The restaurant website did not return an HTML page or PDF menu.");
    }

    const html = homepage.buffer.toString("utf8");
    const homepageText = extractVisibleText(html);
    const homepageScore = scoreMenuText(homepageText);

    const discoveredLinks = extractMenuLinks(html, homepage.url);
    // Someone who gives a page inside a site means that page: following its links could end in
    // another restaurant's menu on the same portal. From a front page, the site's own menu page
    // is preferred, because the front page often shows only a few dishes.
    const linksToMenu = discoveredLinks.some((link) => link.host === homepage.url.host && MENU_PATH.test(link.pathname));
    if (
      FRONT_PAGE_PATH.test(homepage.url.pathname)
        ? countPrices(homepageText) >= MENU_PRICES && !linksToMenu
        : homepageScore >= 10
    ) {
      return {
        upload: {
          filename: "restaurant-menu.txt",
          mimetype: "text/plain",
          buffer: Buffer.from(`Source: ${homepage.url.toString()}\n\n${homepageText}`, "utf8"),
        },
        sourceUrl: homepage.url.toString(),
        openingHours: extractOpeningHoursFromHtml(html),
      };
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
    for (const path of prospectivePaths) {
      try {
        const prospectiveUrl = new URL(path, homepage.url);
        if (!discoveredLinks.some((l) => l.pathname.toLowerCase() === prospectiveUrl.pathname.toLowerCase())) {
          discoveredLinks.push(prospectiveUrl);
          guesses.add(prospectiveUrl.toString());
        }
      } catch {}
    }

    const queue = discoveredLinks
      .slice(0, 12)
      .map((url) => ({ url, depth: 1 }));
    const visited = new Set([homepage.url.toString()]);
    let bestCandidate: { page: DownloadedPage; text: string; score: number } | undefined;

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
      visited.add(candidate.url.toString());
      try {
        const current = download(candidate.url);
        for (const upcoming of queue.slice(0, DOWNLOADS_AHEAD)) void download(upcoming.url).catch(() => {});
        const page = await current;
        if (page.mimetype === "application/pdf") return pdfUpload(page.url, page.buffer);
        if (page.mimetype.includes("html")) {
          pages.push(page);
          const pageText = extractVisibleText(page.buffer.toString("utf8"));
          const pageScore = scoreMenuText(pageText);
          // Between similar pages, the one whose address says it is the menu.
          const rank = (score: number, url: URL) => score + (MENU_PATH.test(url.pathname) ? 10 : 0);
          if (!bestCandidate || rank(pageScore, page.url) > rank(bestCandidate.score, bestCandidate.page.url)) {
            bestCandidate = { page, text: pageText, score: pageScore };
          }
          if (countPrices(pageText) >= MENU_PRICES) break;
          if (candidate.depth < 2) {
            const nestedLinks = extractMenuLinks(
              page.buffer.toString("utf8"),
              page.url,
            ).slice(0, 8);
            // Prioritize links discovered from real pages over blind prospective guesses
            queue.unshift(...nestedLinks.map((url) => ({
              url,
              depth: candidate.depth + 1,
            })));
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

    const best = bestCandidate && bestCandidate.score >= homepageScore
      ? bestCandidate
      : { page: homepage, text: homepageText, score: homepageScore };

    if (!best || (best.text.length < 80 && best.score < 5) || best.score < 1) {
      throw new Error(
        "No readable menu page or PDF was found on the restaurant website. Upload the menu instead.",
      );
    }
    return {
      upload: {
        filename: "restaurant-menu.txt",
        mimetype: "text/plain",
        buffer: Buffer.from(`Source: ${best.page.url.toString()}\n\n${best.text}`, "utf8"),
      },
      sourceUrl: best.page.url.toString(),
      openingHours: discoveredHours,
    };
  }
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

function extractMenuLinks(html: string, baseUrl: URL) {
  const links: Array<{ url: URL; score: number }> = [];
  const addLink = (rawUrl: string, label: string, baseScore = 0, isEmbedded = false) => {
    try {
      const url = new URL(decodeEntities(rawUrl), baseUrl);
      if (!["http:", "https:"].includes(url.protocol)) return;
      const haystack = `${url.pathname} ${url.search} ${label}`.toLowerCase();
      const keywordMatches = haystack.match(
        /\b(menu|menus|carta|cartas|cartes|carte|speisekarte|food|eat|lunch|dinner|migdia|sopar|gastronom\w*|platos|plats|dishes|menjar|proposta|tapes|tapas|burger|burgers|pizza|pizzas|postres|desserts|drinks|bebidas|begudes|takeaway|delivery|order|pedir|demanar|comida|kitchen|cuina|cocina|brunch|breakfast|entrants|starters|mains)\b/g,
      )?.length ?? 0;
      const isPdf = url.pathname.toLowerCase().endsWith(".pdf");
      const isExternalPlatform =
        url.hostname.includes("canva.com") ||
        url.hostname.includes("drive.google.com") ||
        url.hostname.includes("linktr.ee") ||
        url.hostname.includes("qrmenu") ||
        url.hostname.includes("qr-menu") ||
        url.hostname.includes("imenupro.com") ||
        url.hostname.includes("menudigital");
      if (keywordMatches === 0 && !isPdf && !isExternalPlatform) return;
      // A link to another website is somebody else's page: a review, a gift shop, a list of places.
      if (!isPdf && !isExternalPlatform && !isEmbedded && !isSameSite(url, baseUrl)) return;
      links.push({
        url,
        score: baseScore + keywordMatches * 5 + (isPdf ? 30 : 0) + (isExternalPlatform ? 25 : 0) +
          (MENU_PATH.test(url.pathname) ? 20 : 0),
      });
    } catch {
      // Ignore malformed links.
    }
  };

  for (const link of htmlElements(html, ["a"])) {
    const href = attribute(link.openTag, "href");
    if (href && !href.includes("#")) addLink(href, stripTags(link.content), 2);
  }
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
    addLink(raw, "script link", 5);
  }

  return [...new Map(
    links
      .sort((a, b) => b.score - a.score)
      .map((entry) => [entry.url.toString(), entry]),
  ).values()].map((entry) => entry.url);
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
    .slice(0, 120_000);
}

/** Links and version numbers ("^1.49.3") that scripts carry next to the texts people read. */
function isMachineText(text: string) {
  return /^\s*(?:(?:https?:)?\/\/\S+|[\^~v]?\d+(?:\.\d+){2,}\S*)\s*$/i.test(text);
}

/**
 * Amounts next to a currency, or with decimals. Not versions (1.49.3), dates, percentages
 * or numbers inside a link or a name.
 */
export function countPrices(text: string) {
  return text.match(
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
        if (item?.openingHours) {
          if (Array.isArray(item.openingHours)) return item.openingHours.join("; ");
          if (typeof item.openingHours === "string") return item.openingHours;
        }
        if (item?.openingHoursSpecification) {
          const specs = Array.isArray(item.openingHoursSpecification)
            ? item.openingHoursSpecification
            : [item.openingHoursSpecification];
          const parts: string[] = [];
          for (const s of specs) {
            const days = Array.isArray(s.dayOfWeek)
              ? s.dayOfWeek.map((d: string) => String(d).replace(/https?:\/\/schema\.org\//, "").slice(0, 2)).join(",")
              : typeof s.dayOfWeek === "string"
                ? s.dayOfWeek.replace(/https?:\/\/schema\.org\//, "").slice(0, 2)
                : "";
            if (days && s.opens && s.closes) {
              parts.push(`${days} ${s.opens}-${s.closes}`);
            }
          }
          if (parts.length > 0) return parts.join("; ");
        }
      }
    } catch {}
  }

  // 2. Microdata itemprop="openingHours"
  const marked = openTags(html).find((tag) => attribute(tag, "itemprop")?.toLowerCase() === "openinghours");
  if (marked) {
    const after = html.indexOf(marked) + marked.length;
    const next = html.indexOf("<", after);
    const hours = attribute(marked, "content") ?? html.slice(after, next < 0 ? after : next);
    if (hours.trim()) return hours.trim();
  }

  // 3. Common schedule block pattern
  const textPattern =
    /(?:horari[s]?|horario[s]?|opening hours|business hours)[:\s]+([A-Za-zÀ-ÿ0-9:,\s\-–—/|]{8,80})/i;
  const match = html.match(textPattern);
  if (match?.[1]) {
    const candidate = match[1].replace(/<[^<>]+>/g, " ").replace(/\s+/g, " ").trim();
    if (/\d{1,2}[:.]\d{2}/.test(candidate)) {
      return candidate.slice(0, 80);
    }
  }

  return undefined;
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
