/**
 * @file known-restaurants.ts
 * @description The restaurants the server itself has told apps about, with their
 * websites. A menu read for an anonymous visitor is shared with everyone only when
 * it comes from that website: the restaurant a request describes can say anything.
 */

import { FEATURED_RESTAURANTS, type RestaurantCandidate } from "@vegan-tools/domain";
import { CURATED_RESTAURANTS, SEARCHABLE_RESTAURANTS } from "./curated-restaurants.js";

const MAX_LEARNED = 20_000;

function parsed(url: string): URL | undefined {
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`);
  } catch {
    return undefined;
  }
}

function host(url: string | undefined): string | undefined {
  return url ? parsed(url)?.hostname.toLowerCase().replace(/^www\./, "") : undefined;
}

/** A home page, maybe in one language: "/" or "/ca". */
const HOME_PATH = /^\/(?:[a-z]{2}\/?)?$/;

/**
 * The diet of the curated venue whose own domain this is. A pasted link or a QR code does not say
 * which restaurant it belongs to. Only venues that own the whole domain count: a page inside a
 * market's site or a social network says nothing about its neighbours.
 */
export function curatedWebsiteDiet(
  url: string,
  asShown: (venue: RestaurantCandidate) => RestaurantCandidate = (venue) => venue,
): { isVegan?: boolean } {
  const venues = CURATED_RESTAURANTS.filter(
    ({ websiteUrl }) => websiteUrl && HOME_PATH.test(new URL(websiteUrl).pathname) && host(websiteUrl) === host(url),
  );
  return venues.length > 0 && venues.every((venue) => asShown(venue).isVegan) ? { isVegan: true } : {};
}

export class KnownRestaurants {
  private readonly byId = new Map<string, RestaurantCandidate>();

  constructor() {
    this.learn([...FEATURED_RESTAURANTS, ...SEARCHABLE_RESTAURANTS]);
  }

  /** Records restaurants from a provider or our own data, never from a request body. */
  learn(value: unknown) {
    for (const item of Array.isArray(value) ? value : [value]) {
      const candidate = item as Partial<RestaurantCandidate> | undefined;
      if (typeof candidate?.id !== "string" || typeof candidate.name !== "string") continue;
      const previous = this.byId.get(candidate.id);
      if (!previous && this.byId.size >= MAX_LEARNED) this.byId.delete(this.byId.keys().next().value!);
      this.byId.set(candidate.id, {
        ...(candidate as RestaurantCandidate),
        websiteUrl: candidate.websiteUrl ?? previous?.websiteUrl,
      });
    }
  }

  get(id: string | undefined): RestaurantCandidate | undefined {
    const found = id ? this.byId.get(id) : undefined;
    return found ? { ...found } : undefined;
  }

  isOwnWebsite(id: string, url: string): boolean {
    const known = host(this.byId.get(id)?.websiteUrl);
    return known !== undefined && known === host(url);
  }

  /**
   * The one known restaurant whose website this link belongs to, or undefined. A wrong answer shows someone another
   * place's menu, maybe a vegan one, so it must be sure: a shared host (Instagram, Google, a booking page...) says
   * nothing, a website that is one page of a site (a market stall, a branch) only covers that page and what hangs from
   * it, and two matches say nothing about which one.
   */
  findByWebsite(url: string): string | undefined {
    const wanted = parsed(url);
    const wantedHost = host(url);
    if (!wanted || !wantedHost || SHARED_HOSTS.has(wantedHost)) return undefined;
    const matches = [...this.byId.values()].filter(({ websiteUrl }) => {
      const known = host(websiteUrl) === wantedHost ? parsed(websiteUrl!) : undefined;
      if (!known) return false;
      // A query names one place among many (?id=12): it has to be the same one.
      if (known.search) return known.pathname === wanted.pathname && known.search === wanted.search;
      if (HOME_PATH.test(known.pathname)) return true;
      const page = known.pathname.replace(/\/$/, "");
      return wanted.pathname === page || wanted.pathname.startsWith(`${page}/`);
    });
    return matches.length === 1 ? matches[0]!.id : undefined;
  }
}

/** Hosts that many different places use for their page: they cannot identify one restaurant. */
const SHARED_HOSTS = new Set([
  "instagram.com", "facebook.com", "linktr.ee", "linktree.com", "google.com", "maps.google.com", "tripadvisor.com", "tripadvisor.es",
  "thefork.com", "thefork.es", "uber.com", "ubereats.com", "glovoapp.com", "just-eat.es", "justeat.es", "openstreetmap.org", "wa.me",
]);
