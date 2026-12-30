/**
 * @file known-restaurants.ts
 * @description The restaurants the server itself has told apps about, with their
 * websites. A menu read for an anonymous visitor is shared with everyone only when
 * it comes from that website: the restaurant a request describes can say anything.
 */

import { FEATURED_RESTAURANTS, type RestaurantCandidate } from "@vegan-tools/domain";
import { CURATED_RESTAURANTS } from "./curated-restaurants.js";

const MAX_LEARNED = 20_000;

function host(url: string | undefined): string | undefined {
  if (!url) return undefined;
  try {
    return new URL(/^https?:\/\//i.test(url) ? url : `https://${url}`).hostname.toLowerCase().replace(/^www\./, "");
  } catch {
    return undefined;
  }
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
    this.learn([...FEATURED_RESTAURANTS, ...CURATED_RESTAURANTS]);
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
   * The one known restaurant whose website has this host, or undefined. Shared hosts (Instagram, Google, a booking page...)
   * belong to many places, and a host with two restaurants does not say which one: both give undefined.
   */
  findByWebsite(url: string): string | undefined {
    const wanted = host(url);
    if (!wanted || SHARED_HOSTS.has(wanted)) return undefined;
    const matches = [...this.byId.values()].filter((candidate) => host(candidate.websiteUrl) === wanted);
    return matches.length === 1 ? matches[0]!.id : undefined;
  }
}

/** Hosts that many different places use for their page: they cannot identify one restaurant. */
const SHARED_HOSTS = new Set([
  "instagram.com", "facebook.com", "linktr.ee", "linktree.com", "google.com", "maps.google.com", "tripadvisor.com", "tripadvisor.es",
  "thefork.com", "thefork.es", "uber.com", "ubereats.com", "glovoapp.com", "just-eat.es", "justeat.es", "openstreetmap.org", "wa.me",
]);
