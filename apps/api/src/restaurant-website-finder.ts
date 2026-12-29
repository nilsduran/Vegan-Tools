/**
 * @file restaurant-website-finder.ts
 * @description Official restaurant domain resolver using Gemini Search Grounding.
 * Filters out third-party platforms (TripAdvisor, Instagram, Yelp) to discover authentic direct homepages.
 */

import { GoogleGenAI } from "@google/genai";
import type { RestaurantCandidate } from "@vegan-tools/domain";
import { generateOnce } from "./gemini.js";
import { WEBSITE_MODELS } from "./gemini-models.js";
import { downloadPublicUrl } from "./menu-discovery.js";

export interface RestaurantWebsiteFinder {
  find(
    restaurant: RestaurantCandidate,
    excludedWebsiteUrl?: string,
  ): Promise<string | undefined>;
}

const NON_OFFICIAL_HOSTS = [
  "facebook.com",
  "foursquare.com",
  "google.com",
  "instagram.com",
  "opentable.com",
  "thefork.com",
  "tripadvisor.com",
  "ubereats.com",
  "yelp.com",
  "glovoapp.com",
  "just-eat.es",
  "deliveroo.es",
  "tiktok.com",
  "twitter.com",
  "x.com",
];

const SOCIAL_HOSTS = ["facebook.com", "instagram.com", "tiktok.com", "twitter.com", "x.com"];

/** A social network profile: no menu can be read from it. */
export function isSocialProfile(value: string) {
  try {
    const hostname = new URL(/^https?:\/\//i.test(value.trim()) ? value.trim() : `https://${value.trim()}`).hostname.toLowerCase().replace(/^www\./, "");
    return SOCIAL_HOSTS.some((social) => hostname === social || hostname.endsWith(`.${social}`));
  } catch {
    return false;
  }
}

export function isPlausibleOfficialWebsite(value: string) {
  try {
    const raw = !/^https?:\/\//i.test(value.trim()) ? `https://${value.trim()}` : value.trim();
    const url = new URL(raw);
    if (!["http:", "https:"].includes(url.protocol)) return false;
    const hostname = url.hostname.toLowerCase().replace(/^www\./, "");
    return !NON_OFFICIAL_HOSTS.some(
      (blocked) => hostname === blocked || hostname.endsWith(`.${blocked}`),
    );
  } catch {
    return false;
  }
}

/** Words that say what a place is, not which one. */
const GENERIC_WORDS = new Set("bar cafe caffe coffee restaurant restaurante ristorante pizzeria burger vegan vegana vegano vegetarian vegetaria vegetariano food kitchen cuina cocina the and les los las del".split(" "));

const plain = (value: string) => value.normalize("NFD").replace(/\p{M}/gu, "").toLowerCase();
const wordsOf = (value: string) => plain(value).match(/[\p{L}\p{N}]{3,}/gu)?.filter((word) => !GENERIC_WORDS.has(word)) ?? [];
const hostOf = (url: string) => new URL(url).hostname.toLowerCase();

/**
 * The address the model gives, which has read the results. The pages it consulted are mostly directories
 * (a map, a city guide): one is only used when the model gives no address and its domain has the place's name.
 */
export function chooseWebsite(name: string, answer: string | undefined, sources: string[]): string | undefined {
  for (const [match] of answer?.matchAll(/https?:\/\/[^\s<>"')\]*]+/gi) ?? []) {
    const url = match.replace(/[.,;:]+$/, "");
    if (isPlausibleOfficialWebsite(url)) return new URL(url).toString();
  }
  const words = wordsOf(name);
  return sources.find((url) => isPlausibleOfficialWebsite(url) && words.length > 0 && words.every((word) => hostOf(url).includes(word)));
}

/** Whether a page that opened is about this place: an expired domain may now be a betting site. */
export function mentionsPlace(place: Pick<RestaurantCandidate, "name" | "address">, finalUrl: string, html: string): boolean {
  const words = wordsOf(place.name);
  if (words.length === 0) return true;
  const host = hostOf(finalUrl);
  const page = plain(html);
  const street = wordsOf(place.address.split(",")[0] ?? "").filter((word) => word.length > 4 && !/^(carrer|calle|avinguda|avenida|street|avenue|placa|plaza|passeig|paseo|rambla)$/.test(word));
  return words.some((word) => host.includes(word) || page.includes(word)) || street.some((word) => page.includes(word));
}

/** A page that does not open says nothing: many sites refuse servers, and the address may still be right. A page or a domain that does not exist does. */
async function belongsTo(place: RestaurantCandidate, url: string): Promise<boolean> {
  try {
    // Somebody is waiting for the menu: a slow site counts as one that does not open.
    const page = await Promise.race([
      downloadPublicUrl(new URL(url)),
      new Promise<never>((_, reject) => setTimeout(reject, 4_000, new Error("Too slow to check.")).unref()),
    ]);
    return !page.mimetype.includes("html") || mentionsPlace(place, page.url.toString(), page.buffer.toString("utf8"));
  } catch (error) {
    return !/returned (404|410)|could not be reached/.test(String(error));
  }
}

export class GoogleSearchRestaurantWebsiteFinder
  implements RestaurantWebsiteFinder
{
  private readonly cache = new Map<
    string,
    { expiresAt: number; websiteUrl?: string }
  >();

  async find(restaurant: RestaurantCandidate, excludedWebsiteUrl?: string) {
    const apiKey = process.env.GEMINI_API_KEY?.trim();
    if (!apiKey) return undefined;

    const cacheKey = [
      restaurant.name.toLocaleLowerCase(),
      restaurant.address.toLocaleLowerCase(),
      excludedWebsiteUrl?.toLocaleLowerCase() ?? "",
    ].join("|");
    const cached = this.cache.get(cacheKey);
    if (cached && cached.expiresAt > Date.now()) return cached.websiteUrl;

    const ai = new GoogleGenAI({ apiKey });

    const prompt = `Find the official website and online menu for this restaurant:
Name: ${restaurant.name}
Address: ${restaurant.address}
Coordinates: ${restaurant.latitude}, ${restaurant.longitude}
${excludedWebsiteUrl ? `Exclude this social media or directory URL: ${excludedWebsiteUrl}` : ""}

Use Google Search to find the restaurant's authentic homepage domain or online menu (e.g. searching "${restaurant.name} ${restaurant.address || ""}" or "${restaurant.name} carta menu web oficial").
Prefer the restaurant's standalone domain (e.g. .cat, .es, .com) rather than third-party platforms or social networks.
Return the official website URL if found, or NONE if no official website exists.`;

    let responseText: string | undefined;
    let groundedUris: string[] = [];

    for (const model of WEBSITE_MODELS) {
      try {
        const response = await generateOnce(ai, "website", {
          model,
          contents: [prompt],
          config: {
            tools: [{ googleSearch: {} }],
            temperature: 0,
          },
        });
        responseText = response.text;
        groundedUris = response.candidates?.flatMap((candidate) =>
          candidate.groundingMetadata?.groundingChunks?.flatMap(
            (chunk) => chunk.web?.uri ? [chunk.web.uri] : [],
          ) ?? []
        ) ?? [];
        if (responseText || groundedUris.length > 0) break;
      } catch {
        // Try next model fallback
      }
    }

    const resolved = await Promise.all(groundedUris.slice(0, 8).map((uri) => resolveGroundedWebsite(uri)));
    const chosen = chooseWebsite(restaurant.name, responseText, resolved.filter((url) => url !== undefined));
    const websiteUrl = chosen && (await belongsTo(restaurant, chosen)) ? chosen : undefined;

    this.cache.set(cacheKey, {
      expiresAt: Date.now() + (websiteUrl ? 7 * 24 * 60 * 60_000 : 10 * 60_000),
      websiteUrl,
    });
    return websiteUrl;
  }
}

async function resolveGroundedWebsite(value: string) {
  try {
    const url = new URL(value);
    if (
      url.hostname !== "vertexaisearch.cloud.google.com" &&
      isPlausibleOfficialWebsite(url.toString())
    ) {
      return url.toString();
    }
    if (url.hostname !== "vertexaisearch.cloud.google.com") return undefined;
    // Read where Google's grounding link points without following it: following it made the
    // server request whatever site (or internal address) the redirect named.
    const response = await fetch(url, {
      redirect: "manual",
      signal: AbortSignal.timeout(6_000),
    });
    await response.body?.cancel();
    const location = response.headers.get("location");
    if (!location) return undefined;
    const resolved = new URL(location, url).toString();
    return isPlausibleOfficialWebsite(resolved) ? resolved : undefined;
  } catch {
    return undefined;
  }
}
