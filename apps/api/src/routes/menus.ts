/**
 * @file menus.ts
 * @description API endpoints for restaurant menu discovery, AI scraping/analysis, dish classification,
 * user-submitted corrections/patches, dish feedback polishing, and custom restaurant notes.
 */

import { DailyLimitError } from "../gemini-budget.js";
import type { FastifyInstance, FastifyRequest } from "fastify";
import {
  dishFeedbackRequestSchema,
  dishReportRequestSchema,
  menuPatchSchema,
  NOT_A_MENU_ERROR,
  restaurantCandidateSchema,
  restaurantNotesRequestSchema,
  type MenuDraft,
  type MenuSection,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import type { Repository } from "../store.js";
import type { MenuAnalyzer } from "../menu-analyzer.js";
import { MenuReadings } from "../menu-readings.js";
import { MenuDiscoveryError, type MenuDiscoverer } from "../menu-discovery.js";
import {
  type RestaurantWebsiteFinder,
  isPlausibleOfficialWebsite,
  isSocialProfile,
} from "../restaurant-website-finder.js";
import type { RestaurantMenuCache } from "../restaurant-menu-cache.js";
import { loadSourcesFromStore, type MenuSourceStore } from "../menu-source-store.js";
import type { DishFeedbackPolisher } from "../dish-feedback-polisher.js";
import { authenticateRequest, createTokenVerifier, type TokenVerifier } from "../auth.js";
import { usageCounters } from "../usage-counters.js";
import { trustedRestaurantDiet } from "../curated-restaurants.js";
import { type CommunityEdits, createCommunityEdits, DAILY_EDIT_LIMIT, dishKey, sectionOf, type EditSnapshot } from "../community-edits.js";
import { createDishReportStore, type DishReportStore } from "../dish-reports.js";
import { brandMenuKey } from "../brand-menu.js";
import { fingerprint, isReplaceable, isSameSource, mayReplace, RECHECK_AFTER_MS, wasCheckedRecently } from "../menu-refresh.js";
import { asShared, findBrandMenu, findSharedMenu, isListedAsVegan } from "../shared-menu.js";
import { doubtAnimalDishes, doubtVagueDishes } from "../menu-verification.js";
import { curatedWebsiteDiet, KnownRestaurants } from "../known-restaurants.js";

async function withTimeout<T>(
  promise: Promise<T>,
  timeoutMs: number,
  timeoutMessage: string,
): Promise<T> {
  let timer: NodeJS.Timeout | undefined;
  const timeoutPromise = new Promise<never>((_, reject) => {
    timer = setTimeout(() => reject(new Error(timeoutMessage)), timeoutMs);
  });
  try {
    return await Promise.race([promise, timeoutPromise]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

const SEARCH_TOO_LONG = "Finding a menu on the restaurant website took too long.";

const NO_DISHES = "The website menu was found, but no dishes could be extracted. Upload the PDF or menu photos instead.";

function friendlyMenuError(error: unknown): string {
  const message = error instanceof Error ? error.message : "";
  if (error instanceof DailyLimitError || error instanceof MenuDiscoveryError || message === NOT_A_MENU_ERROR) return message;
  if (message === SEARCH_TOO_LONG) return message;
  if (/quota|exhausted|429|resource/i.test(message)) {
    return "The menu service is busy right now. Please try again in a moment.";
  }
  if (/not configured|api key/i.test(message)) {
    return "Menu analysis is not configured on the API server.";
  }
  if (/model.*unavailable|not found/i.test(message)) {
    return "The menu service is busy right now. Please try again in a moment.";
  }
  if (/took too long|timeout/i.test(message)) {
    return "Reading the menu took too long. Try again, or upload clear photos or a PDF of the menu.";
  }
  return "The menu could not be read. Try again, or upload clear photos or a PDF of the menu.";
}

export interface MenuRoutesOptions {
  repo: Repository;
  menuAnalyzer: MenuAnalyzer;
  menuDiscoverer: MenuDiscoverer;
  restaurantWebsiteFinder: RestaurantWebsiteFinder;
  restaurantMenuCache: RestaurantMenuCache;
  menuSourceStore: MenuSourceStore;
  dishFeedbackPolisher: DishFeedbackPolisher;
  verifyToken?: TokenVerifier;
  knownRestaurants?: KnownRestaurants;
  communityEdits?: CommunityEdits;
  dishReports?: DishReportStore;
}

/** What a browser may send as a menu; the originals are served back with this type. */
const MENU_UPLOAD_TYPES = /^(?:image\/(?:jpeg|png|webp|gif|heic|heif)|application\/pdf|text\/plain)$/;

/** How long a poll waits for more dishes (the app asks every 1.5 s, menu-polling.ts). */
const HOLD_POLL_MS = 1_200;

export async function menuRoutes(app: FastifyInstance, options: MenuRoutesOptions) {
  const {
    repo,
    menuAnalyzer,
    menuDiscoverer,
    restaurantWebsiteFinder,
    restaurantMenuCache,
    menuSourceStore,
    dishFeedbackPolisher,
  } = options;
  const verifyToken = options.verifyToken ?? createTokenVerifier();
  const knownRestaurants = options.knownRestaurants ?? new KnownRestaurants();
  const communityEdits = options.communityEdits ?? createCommunityEdits();
  const dishReports = options.dishReports ?? createDishReportStore();
  const currentEdits = (request: FastifyRequest) =>
    communityEdits.current((error) => request.log.error({ error }, "Community edits could not be read"));

  /**
   * What an analysis may assume that the dishes are. Nothing, when people's corrections cannot be read.
   * Give a `website` only when nobody says which restaurant it is: the search for a place's website may
   * find the one of a curated venue with the same name.
   */
  function assumedDiet(edits: EditSnapshot, restaurant: RestaurantCandidate | undefined, website?: string): { isVegan?: boolean; isVegetarian?: boolean } {
    if (!edits.complete) return {};
    const asShown = (venue: RestaurantCandidate) => edits.place(venue).restaurant;
    if (website) return curatedWebsiteDiet(website, asShown);
    // The server's own record, when it has one: the one in a request can say anything.
    return trustedRestaurantDiet(knownRestaurants.get(restaurant?.id) ?? restaurant, asShown);
  }

  /**
   * How the visitor sees the dishes of a menu that is being read. The shared cache keeps the menu as it was
   * read, because what is said about the place can change (shared-menu.ts).
   */
  function dishesAsShown(edits: EditSnapshot, restaurant: RestaurantCandidate | undefined, assumed: ReturnType<typeof assumedDiet>) {
    const known = knownRestaurants.get(restaurant?.id);
    const doubt = known && isListedAsVegan(known, known.isVegan, edits) ? doubtAnimalDishes : doubtVagueDishes;
    return <T extends { sections: MenuSection[] }>(menu: T): T => (assumed.isVegan ? menu : { ...menu, sections: doubt(menu.sections) });
  }

  /** What is saved for everyone: with what the server knows about the place, and not only what the browser sent. */
  const toSave = (restaurant: RestaurantCandidate) => ({
    ...restaurant,
    listedAsVegan: knownRestaurants.get(restaurant.id)?.isVegan || undefined,
  });

  /** Only a menu from the website the server knows is the brand's: an uploaded one is of that place alone. */
  function brandKeyOf(id: string, website: string, assumed: ReturnType<typeof assumedDiet>) {
    const known = knownRestaurants.get(id);
    return known && knownRestaurants.isOwnWebsite(id, website) ? brandMenuKey({ name: known.name, websiteUrl: website }, assumed) : undefined;
  }

  /** Reading a menu takes minutes: someone may have said meanwhile that the place is not vegan. */
  async function stillHolds(request: FastifyRequest, assumed: ReturnType<typeof assumedDiet>, restaurant: RestaurantCandidate) {
    const now = assumedDiet(await currentEdits(request), restaurant);
    return (!assumed.isVegan || now.isVegan) && (!assumed.isVegetarian || now.isVegetarian);
  }

  /** The visitor's own draft, or a published menu when they are signed in. */
  async function editableMenu(request: FastifyRequest, id: string, token = "") {
    const own = await repo.getMenu(id, token);
    if (own) return own;
    const published = await repo.getPublicMenu(id);
    if (!published) return undefined;
    const user = await authenticateRequest(request, verifyToken);
    if (!user) return "signin" as const;
    request.log.info({ menuId: published.id, userId: user.id }, "Published menu edited");
    return published;
  }

  /** Menus this process is reading now. */
  const readings = new MenuReadings();

  app.get<{ Params: { menuId: string; storedName: string } }>(
    "/v1/menu-sources/:menuId/:storedName",
    async (request, reply) => {
      const source = await menuSourceStore.read(
        request.params.menuId,
        request.params.storedName,
      );
      if (!source) {
        return reply.code(404).send({
          code: "NOT_FOUND",
          message: "Original menu source not found.",
        });
      }
      return reply
        .type(source.mimeType)
        .header("Cache-Control", "public, max-age=3600")
        .send(source.buffer);
    },
  );

  app.post<{
    Body: {
      restaurantName?: string;
      websiteUrl?: string;
      restaurant?: unknown;
      /** Whose menu it is, when it is read again from a link instead of looked for. */
      restaurantId?: string;
    };
  }>("/v1/menus/discover", { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } }, async (request, reply) => {
    const parsedRestaurant = restaurantCandidateSchema.safeParse(
      request.body?.restaurant,
    );
    const restaurant = parsedRestaurant.success
      ? parsedRestaurant.data
      : undefined;
    const signedIn = await authenticateRequest(request, verifyToken);
    const known = knownRestaurants.get(restaurant?.id);
    const place = restaurant ?? knownRestaurants.get(request.body?.restaurantId);
    const isBareLink = !restaurant && !request.body?.restaurantId && !request.body?.restaurantName?.trim();
    const edits = await currentEdits(request);

    const sendRead = async (menu: MenuDraft) => {
      const draft = await repo.createMenu();
      const sessionMenu = { ...menu, id: draft.id, editToken: draft.editToken };
      await repo.setMenu(sessionMenu);
      return reply.code(200).send(sessionMenu);
    };
    /** Other places of the brand may have the same page as their website, and then the same menu. */
    const readForBrand = async (website: string | undefined) => {
      if (!restaurant || !website) return undefined;
      try {
        return (await findBrandMenu({ ...restaurant, websiteUrl: website }, restaurantMenuCache, edits, known))?.menu;
      } catch (cacheError) {
        request.log.warn({ err: cacheError }, "Brand menu lookup failed");
        return undefined;
      }
    };

    const listedWebsite = restaurant?.websiteUrl ?? known?.websiteUrl;
    // A menu someone already read is the answer: look for it before anything else,
    // above all before searching the web for the restaurant's site.
    if (restaurant) {
      try {
        const entry = await restaurantMenuCache.get(restaurant);
        const cached = entry && asShared(entry, edits, known);
        const own = cached?.menu.status === "ready" && cached.menu.sections.length > 0 ? cached.menu : undefined;
        const ready = own ?? (entry ? undefined : await readForBrand(listedWebsite));
        const cacheHit = Boolean(ready);
        usageCounters.increment(cacheHit ? "menus.cache.hit" : "menus.cache.miss");
        if (ready) return await sendRead(ready);
      } catch (cacheError) {
        request.log.warn({ cacheError }, "Restaurant menu cache lookup failed");
      }
    }

    let websiteUrl = request.body?.websiteUrl?.trim();
    if (!websiteUrl && restaurant) {
      if (restaurant.websiteUrl && isPlausibleOfficialWebsite(restaurant.websiteUrl)) {
        websiteUrl = restaurant.websiteUrl.trim();
      } else {
        try {
          const found = await restaurantWebsiteFinder.find(
            known ?? restaurant,
            restaurant.websiteUrl,
          );
          if (found) {
            if (known && !known.websiteUrl) knownRestaurants.learn({ ...known, websiteUrl: found.trim() });
            websiteUrl = found.trim();
            restaurant.websiteUrl = websiteUrl;
          } else if (restaurant.websiteUrl) {
            websiteUrl = restaurant.websiteUrl.trim();
          }
        } catch {
          // Fall through to error below
        }
      }
    } else if (websiteUrl && restaurant && !isPlausibleOfficialWebsite(websiteUrl)) {
      try {
        const found = await restaurantWebsiteFinder.find(restaurant, websiteUrl);
        if (found) {
          websiteUrl = found.trim();
          restaurant.websiteUrl = websiteUrl;
        }
      } catch {
        // Fall back to original
      }
    }

    if (!websiteUrl) {
      return reply.code(400).send({
        code: "RESTAURANT_WEBSITE_REQUIRED",
        message: "Enter a valid website or menu link.",
      });
    }
    if (!/^https?:\/\//i.test(websiteUrl)) {
      websiteUrl = `https://${websiteUrl}`;
    }
    let normalizedWebsite: string;
    let fallbackName = "";
    try {
      const parsed = new URL(websiteUrl);
      if (!["http:", "https:"].includes(parsed.protocol)) throw new Error();
      normalizedWebsite = parsed.toString();
      fallbackName = parsed.hostname.replace(/^www\./i, "").split(".")[0] ?? "Restaurant";
      if (fallbackName) {
        fallbackName = fallbackName.charAt(0).toUpperCase() + fallbackName.slice(1);
      }
    } catch {
      return reply.code(400).send({
        code: "INVALID_WEBSITE",
        message: "Enter a valid public restaurant website.",
      });
    }

    if (restaurant ? !isPlausibleOfficialWebsite(normalizedWebsite) : isSocialProfile(normalizedWebsite)) {
      return reply.code(422).send({
        code: "SOCIAL_MEDIA_NOT_CRAWLABLE",
        message: "This restaurant only has a social profile (such as Instagram). Enter a direct link to their menu or upload photos/PDF.",
      });
    }

    // The website may not have been known until now.
    if (websiteUrl !== listedWebsite) {
      const ready = await readForBrand(websiteUrl);
      if (ready) return sendRead(ready);
    }

    const restaurantName =
      restaurant?.name ?? (request.body?.restaurantName?.trim() || fallbackName || "Restaurant");

    const draft = await repo.createMenu();

    let crawledWebsite = normalizedWebsite;
    const discoverWithFallback = async () => {
      try {
        return await withTimeout(
          menuDiscoverer.discover(normalizedWebsite),
          25_000,
          SEARCH_TOO_LONG,
        );
      } catch (initialError) {
        if (!restaurant) throw initialError;
        const fallbackWebsite = await restaurantWebsiteFinder.find(
          { ...(known ?? restaurant), websiteUrl: undefined },
          normalizedWebsite,
        );
        if (!fallbackWebsite || fallbackWebsite === normalizedWebsite) {
          throw initialError;
        }
        request.log.info(
          { rejectedWebsite: normalizedWebsite, fallbackWebsite },
          "Retrying menu discovery with a verified website",
        );
        crawledWebsite = fallbackWebsite;
        // Found by the server for a restaurant it knows: as good as the listed one.
        if (known) knownRestaurants.learn({ ...known, websiteUrl: fallbackWebsite });
        return withTimeout(
          menuDiscoverer.discover(fallbackWebsite),
          25_000,
          SEARCH_TOO_LONG,
        );
      }
    };
    const found = { restaurantName, sourceUrl: normalizedWebsite, sourceLabel: "Restaurant website", stage: "finding" as const };
    readings.start(draft.id, found);
    let discoveredOpeningHours: string | undefined;
    let isIncomplete = false;
    let assumed: ReturnType<typeof assumedDiet> = {};
    let asShown = dishesAsShown(edits, undefined, assumed);
    const work = withTimeout(
      discoverWithFallback(),
      55_000,
      SEARCH_TOO_LONG,
    )
      .then(async (discovered) => {
        discoveredOpeningHours = discovered.openingHours;
        isIncomplete = discovered.incomplete === true;
        const latestEdits = await currentEdits(request);
        assumed = assumedDiet(latestEdits, place, isBareLink ? crawledWebsite : undefined);
        asShown = dishesAsShown(latestEdits, place, assumed);
        // The pictures first: the page of each dish is counted from them.
        const files = [...(discovered.images ?? []), discovered.upload];
        // The original is stored while the menu is read, not before.
        const saving = menuSourceStore.save(draft.id, files).catch((sourceError: unknown) => {
          request.log.warn({ sourceError }, "Discovered menu source could not be saved");
          return [];
        });
        readings.update(draft.id, { stage: "reading", sourceUrl: discovered.sourceUrl });
        void saving.then((sourceFiles) => readings.update(draft.id, { sourceFiles }));
        return withTimeout(
          menuAnalyzer.analyze(draft, files, {
            ...assumed,
            restaurantName,
            onProgress: (progress) => readings.update(draft.id, asShown(progress)),
          }),
          180_000,
          "Menu analysis took too long. Please try again.",
        ).then(async (result) => {
          const dishCount = result.sections.reduce(
            (total, section) => total + section.items.length,
            0,
          );
          if (dishCount === 0) {
            throw new MenuDiscoveryError(NO_DISHES);
          }
          return {
            ...result,
            sourceFiles: await saving,
            sourceHash: fingerprint(files),
            restaurantName,
            sourceUrl: discovered.sourceUrl,
            sourceLabel: "Restaurant website",
          };
        });
      })
      .then(async (result) => {
        await repo.setMenu(asShown(result));
        // Anyone may read a menu; it is shared when an account vouches for it, or
        // when it comes from the website the server knows for this restaurant.
        // One without some of its sections is not: it would pass for the whole menu.
        const shared = isIncomplete
          ? undefined
          : signedIn
          ? restaurant
          : restaurant && knownRestaurants.isOwnWebsite(restaurant.id, crawledWebsite)
            ? knownRestaurants.get(restaurant.id)
            : undefined;
        if (shared && (await stillHolds(request, assumed, shared))) {
          if (discoveredOpeningHours && !shared.openingHours) {
            shared.openingHours = discoveredOpeningHours;
          }
          try {
            await restaurantMenuCache.save({ ...toSave(shared), brandKey: brandKeyOf(shared.id, crawledWebsite, assumed) }, result);
          } catch (cacheError) {
            request.log.warn({ cacheError }, "Shared menu cache write failed");
          }
        }
      })
      .catch(async (error: unknown) => {
        request.log.warn({ err: error }, "Website menu discovery failed");
        await repo.setMenu({
          ...draft,
          restaurantName,
          sourceUrl: normalizedWebsite,
          sourceLabel: "Restaurant website",
          // The dishes already on screen stay there; an unfinished menu is not shared.
          sections: readings.get(draft.id)?.sections ?? [],
          status: "failed",
          error: error instanceof Error && error.message === "No dishes could be read in this menu." ? NO_DISHES : friendlyMenuError(error),
        });
      });
    readings.track(draft.id, work);
    return reply.code(202).send({ ...draft, ...found });
  });

  /** When each saved menu was last asked for again, so that the same website is not read over and over. */
  const refreshed = new Map<string, number>();
  /** A reading that failed may be tried again after this long. */
  const RETRY_FAILED_AFTER_MS = 10 * 60 * 1000;

  /**
   * Reads a saved menu again from its own website, the one in the saved record and never one that a browser
   * sends. When the website gives the same files, nothing is paid for and only the date of the check changes.
   */
  app.post<{ Params: { id: string } }>("/v1/restaurants/:id/menu/refresh", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (request, reply) => {
    const known = knownRestaurants.get(request.params.id);
    const signedIn = await authenticateRequest(request, verifyToken);
    const edits = await currentEdits(request);
    const entry = await restaurantMenuCache.get(known ?? {
      id: request.params.id.replace(/^(?:featured-|curated-)/, ""),
      name: "",
      address: "",
      latitude: 0,
      longitude: 0,
      mapUrl: "",
      provider: "curated",
    });
    const sourceUrl = entry?.menu.sourceUrl;
    if (!entry || !sourceUrl || !asShared(entry, edits, known)) {
      return reply.code(404).send({ code: "MENU_NOT_FOUND", message: "No menu available for this restaurant yet." });
    }
    const { restaurant: place, menu: saved } = entry;
    const last = refreshed.get(place.id) ?? 0;
    if (wasCheckedRecently(saved) || Date.now() - last < RECHECK_AFTER_MS) return { outcome: "recent" };
    refreshed.set(place.id, Date.now());

    let discovered: Awaited<ReturnType<MenuDiscoverer["discover"]>>;
    try {
      discovered = await withTimeout(menuDiscoverer.discover(sourceUrl), 25_000, SEARCH_TOO_LONG);
    } catch (error) {
      refreshed.delete(place.id);
      request.log.warn({ err: error }, "Menu refresh could not open the website");
      return reply.code(502).send({ code: "SOURCE_NOT_OPENED", message: friendlyMenuError(error) });
    }
    const files = [...(discovered.images ?? []), discovered.upload];
    /** Someone may have uploaded the menu, or said that the place is not vegan, while the website was read. */
    const isStillSaved = async (latest: EditSnapshot) => {
      const current = await restaurantMenuCache.get(place);
      return Boolean(current && current.menu.id === saved.id && current.savedAt === entry.savedAt && asShared(current, latest, known));
    };
    const originals = await loadSourcesFromStore(menuSourceStore, saved.id, saved.sourceFiles).catch(() => []);
    if (!discovered.incomplete && isSameSource(saved, originals, files)) {
      const latest = await currentEdits(request);
      // Saving renews the date of the record, which would undo a later "not vegan".
      if (latest.complete && (await isStillSaved(latest))) {
        await restaurantMenuCache.save(place, { ...saved, sourceCheckedAt: new Date().toISOString(), sourceHash: fingerprint(files) });
      }
      return { outcome: "unchanged" };
    }

    const assumed = assumedDiet(edits, place);
    const asShown = dishesAsShown(edits, place, assumed);
    const draft = await repo.createMenu();
    const about = { restaurantName: saved.restaurantName || place.name, sourceUrl: discovered.sourceUrl, sourceLabel: "Restaurant website" };
    readings.start(draft.id, { ...about, stage: "reading" });
    const work = (async () => {
      const sourceFiles = await menuSourceStore.save(draft.id, files).catch((sourceError: unknown) => {
        request.log.warn({ sourceError }, "Discovered menu source could not be saved");
        return [];
      });
      const result = await withTimeout(
        menuAnalyzer.analyze(draft, files, {
          ...assumed,
          restaurantName: about.restaurantName,
          onProgress: (progress) => readings.update(draft.id, asShown(progress)),
        }),
        180_000,
        "Menu analysis took too long. Please try again.",
      );
      if (!result.sections.some((section) => section.items.length > 0)) throw new MenuDiscoveryError(NO_DISHES);
      const { communityNotes, communityNotesCa } = saved;
      const read = { ...result, ...about, sourceFiles, sourceHash: fingerprint(files), communityNotes, communityNotesCa };
      // As when it is read the first time: an account vouches for it, or it is the restaurant's own website.
      const vouched = Boolean(signedIn) || knownRestaurants.isOwnWebsite(place.id, discovered.sourceUrl);
      const latest = await currentEdits(request);
      if (vouched && !discovered.incomplete && isReplaceable(saved) && mayReplace(place, saved, read, latest) && (await stillHolds(request, assumed, place)) && (await isStillSaved(latest))) {
        await restaurantMenuCache.save(place, read).catch((cacheError: unknown) => {
          request.log.warn({ cacheError }, "Shared menu cache write failed");
        });
      }
      // Ready only now, so that whoever follows it finds the shared menu already changed. With people's
      // corrections, because this reading may be shown without replacing the saved one.
      await repo.setMenu(latest.menu(place, asShown(read)));
    })().catch(async (error: unknown) => {
      request.log.warn({ err: error }, "Menu refresh failed");
      refreshed.set(place.id, Date.now() - RECHECK_AFTER_MS + RETRY_FAILED_AFTER_MS);
      await repo.setMenu({ ...draft, ...about, sections: [], status: "failed", error: friendlyMenuError(error) });
    });
    readings.track(draft.id, work);
    return reply.code(202).send({ outcome: "reading", draft: { ...draft, ...about, stage: "reading" } });
  });

  app.post("/v1/menus/analyses", { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } }, async (request, reply) => {
    const uploads: Array<{ filename: string; mimetype: string; buffer: Buffer }> = [];
    let restaurantName = "";
    let sourceUrl: string | undefined;
    let restaurant: RestaurantCandidate | undefined;
    const signedIn = await authenticateRequest(request, verifyToken);
    let unsupported = false;
    for await (const part of request.parts()) {
      if (part.type === "file") {
        if (!MENU_UPLOAD_TYPES.test(part.mimetype)) unsupported = true;
        uploads.push({
          filename: part.filename,
          mimetype: part.mimetype,
          buffer: await part.toBuffer(),
        });
      } else if (part.fieldname === "restaurantName" && typeof part.value === "string") {
        restaurantName = part.value.trim().slice(0, 200);
      } else if (part.fieldname === "sourceUrl" && typeof part.value === "string") {
        try {
          const parsed = new URL(part.value);
          if (["http:", "https:"].includes(parsed.protocol)) sourceUrl = parsed.toString();
        } catch {
          sourceUrl = undefined;
        }
      } else if (part.fieldname === "restaurant" && typeof part.value === "string") {
        try {
          const parsed = restaurantCandidateSchema.safeParse(JSON.parse(part.value));
          if (parsed.success) restaurant = parsed.data;
        } catch {
          restaurant = undefined;
        }
      }
    }
    if (uploads.length === 0) {
      return reply.code(400).send({ code: "FILES_REQUIRED", message: "Upload at least one menu file." });
    }
    if (unsupported) {
      return reply.code(400).send({ code: "UNSUPPORTED_FILE", message: "Upload photos, a PDF or a text file." });
    }

    const edits = await currentEdits(request);
    const assumed = assumedDiet(edits, restaurant);
    const asShown = dishesAsShown(edits, restaurant, assumed);
    const draft = await repo.createMenu();
    // The originals are stored while the menu is read, not before.
    const saving = menuSourceStore.save(draft.id, uploads).catch((sourceError: unknown) => {
      request.log.warn({ sourceError }, "Original menu source could not be saved");
      return [];
    });
    const progress = { restaurantName: restaurantName || restaurant?.name || "", sourceUrl, stage: "reading" as const };
    readings.start(draft.id, progress);
    void saving.then((sourceFiles) => readings.update(draft.id, { sourceFiles }));
    const work = withTimeout(
      menuAnalyzer.analyze(draft, uploads, {
        ...assumed,
        restaurantName: restaurantName || restaurant?.name,
        onProgress: (news) => readings.update(draft.id, asShown(news)),
      }),
      180_000,
      "Menu analysis took too long. Please try again.",
    )
      .then(async (result) => {
        const completed = {
          ...result,
          sourceFiles: await saving,
          restaurantName: restaurantName || result.restaurantName,
          sourceUrl,
          sourceLabel: sourceUrl ? "Restaurant website and saved menu" : result.sourceLabel,
        };
        await repo.setMenu(asShown(completed));
        // Uploaded files can be anything: only an account makes them everyone's menu.
        if (restaurant && signedIn && (await stillHolds(request, assumed, restaurant))) {
          request.log.info({ restaurantId: restaurant.id, userId: signedIn.id }, "Menu upload shared");
          try {
            await restaurantMenuCache.save(toSave(restaurant), completed);
          } catch (cacheError) {
            request.log.warn({ cacheError }, "Shared menu cache write failed");
          }
        }
      })
      .catch(async (error: unknown) => {
        request.log.warn({ err: error }, "Menu analysis failed");
        await repo.setMenu({
          ...draft,
          restaurantName: progress.restaurantName,
          sourceUrl,
          sections: readings.get(draft.id)?.sections ?? [],
          status: "failed",
          error: friendlyMenuError(error),
        });
      });
    readings.track(draft.id, work);
    return reply.code(202).send({ ...draft, ...progress });
  });

  app.get("/v1/menus/recent", async (request) => {
    try {
      const edits = await currentEdits(request);
      return (await restaurantMenuCache.list(12)).flatMap((entry) =>
        edits.place(entry.restaurant).closed ? [] : (asShared(entry, edits) ?? []),
      );
    } catch (error) {
      request.log.warn({ error }, "Shared menu cache read failed");
      return [];
    }
  });

  app.get<{ Params: { id: string }; Querystring: { token?: string; seen?: string } }>(
    "/v1/menus/analyses/:id",
    async (request, reply) => {
      const token = request.query.token ?? "";
      let menu = await repo.getMenu(request.params.id, token);
      if (!menu) {
        return reply.code(404).send({ code: "NOT_FOUND", message: "Menu draft not found." });
      }
      if (menu.status === "processing") {
        // The answer waits a little for news: a finished menu or new dishes are seen at once.
        await readings.news(menu.id, Number(request.query.seen ?? NaN), HOLD_POLL_MS);
        const progress = readings.get(menu.id);
        menu = progress ? { ...menu, ...progress } : (await repo.getMenu(menu.id, token)) ?? menu;
      }
      return menu;
    },
  );

  app.patch<{
    Params: { id: string };
    Querystring: { token?: string };
    Body: unknown;
  }>("/v1/menus/analyses/:id", async (request, reply) => {
    const parsed = menuPatchSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "INVALID_MENU", issues: parsed.error.issues });
    }
    const menu = await repo.updateMenu(request.params.id, request.query.token ?? "", parsed.data);
    if (!menu) return reply.code(404).send({ code: "NOT_FOUND", message: "Menu draft not found." });
    return menu;
  });

  app.post<{
    Params: { id: string };
    Querystring: { token?: string };
  }>("/v1/menus/:id/publish", async (request, reply) => {
    const menu = await repo.publishMenu(request.params.id, request.query.token ?? "");
    if (!menu) {
      return reply.code(409).send({ code: "NOT_READY", message: "Review the menu before publishing." });
    }
    return menu;
  });

  app.post<{
    Params: { id: string };
    Querystring: { token?: string; highAccuracy?: string };
  }>("/v1/menus/:id/reanalyze", { config: { rateLimit: { max: 5, timeWindow: "1 minute" } } }, async (request, reply) => {
    const signedIn = await authenticateRequest(request, verifyToken);
    let menu = await repo.getMenu(request.params.id, request.query.token ?? "");
    if (!menu) {
      // Without the draft edit token, re-running an already public menu costs AI quota
      // and replaces it, so it requires a verified account.
      if (!signedIn) {
        return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to reanalyze a published menu." });
      }
      menu = await repo.getPublicMenu(request.params.id);
    }
    if (!menu) {
      return reply.code(404).send({ code: "NOT_FOUND", message: "Menu not found." });
    }

    const sourceFiles = menu.sourceFiles || [];
    const uploads = await loadSourcesFromStore(menuSourceStore, menu.id, sourceFiles);
    if (uploads.length === 0) {
      return reply.code(400).send({
        code: "NO_SOURCES",
        message: "No original source files available to reanalyze. Please upload the menu photos or PDF.",
      });
    }

    // A published menu stays up as it is until the new reading is ready.
    const published = menu.status === "published";
    const processingDraft = { ...menu, status: "processing" as const, error: undefined };
    if (!published) await repo.setMenu(processingDraft);

    try {
      const highAccuracy = request.query.highAccuracy !== "false";
      const reading = await withTimeout(
        menuAnalyzer.analyze(processingDraft, uploads, { highAccuracy }),
        180_000,
        "Menu reanalysis took too long. Please try again.",
      );
      const analyzed = published ? { ...reading, status: "published" as const, publicSlug: menu.publicSlug } : reading;
      await repo.setMenu(analyzed);
      if (menu.restaurantName && signedIn) {
        try {
          await restaurantMenuCache.save(
            {
              id: menu.id,
              name: menu.restaurantName,
              address: menu.sourceLabel || "",
              latitude: 0,
              longitude: 0,
              mapUrl: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(menu.restaurantName)}`,
              provider: "curated",
            },
            analyzed,
          );
        } catch (cacheError) {
          request.log.warn({ cacheError }, "Shared menu cache reanalysis write failed");
        }
      }
      return reply.send(analyzed);
    } catch (reanalysisError) {
      const errorMsg = reanalysisError instanceof Error ? reanalysisError.message : "Reanalysis failed.";
      const failedDraft = { ...menu, status: "failed" as const, error: errorMsg };
      if (!published) await repo.setMenu(failedDraft);
      return reply.code(500).send({ code: "ANALYSIS_FAILED", message: errorMsg });
    }
  });

  app.get<{ Params: { slug: string } }>("/v1/public/menus/:slug", async (request, reply) => {
    const menu = await repo.getPublicMenu(request.params.slug);
    if (!menu) return reply.code(404).send({ code: "NOT_FOUND", message: "Public menu not found." });
    const { editToken: _private, ...publicMenu } = menu;
    return publicMenu;
  });

  app.post<{
    Params: { id: string; dishId: string };
    Querystring: { token?: string };
    Body: unknown;
  }>("/v1/menus/:id/dishes/:dishId/feedback", { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } }, async (request, reply) => {
    const parsed = dishFeedbackRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "INVALID_FEEDBACK", issues: parsed.error.issues });
    }
    const { verdict, rawNote, targetModification, restaurantId } = parsed.data;

    // With an account, the correction is for the menu everyone sees.
    if (restaurantId) {
      const known = knownRestaurants.get(restaurantId);
      const shared = await findSharedMenu(restaurantId, restaurantMenuCache, await currentEdits(request), known);
      const dish = shared?.menu.sections.flatMap((section) => section.items).find((item) => item.id === request.params.dishId);
      const own = await repo.getMenu(request.params.id, request.query.token ?? "");
      const ownDish = own?.sections.flatMap((section) => section.items).find((item) => item.id === request.params.dishId);
      // Dish ids can repeat between menus: a draft read from elsewhere must not correct another dish here.
      const sameDish = !own || (dish && ownDish && dishKey(ownDish.originalName || ownDish.name) === dishKey(dish.originalName || dish.name));
      const user = dish && sameDish ? await authenticateRequest(request, verifyToken) : undefined;
      if (shared && dish && user) {
        const polished = await dishFeedbackPolisher.polishDishFeedback({
          dishName: dish.name || dish.originalName,
          dishDescription: dish.description,
          verdict,
          rawNote,
          targetModification,
        });
        let saved: boolean;
        try {
          saved = await communityEdits.add({
            place: shared.place,
            dish: dishKey(dish.originalName || dish.name),
            userId: user.id,
            changes: { dish: { verdict, ...polished, modifiableTo: targetModification, section: sectionOf(shared.menu, dish.id) } },
            note: rawNote.trim().slice(0, 500) || undefined,
          });
        } catch (error) {
          request.log.error({ error, restaurantId }, "Dish correction could not be saved");
          return reply.code(503).send({ code: "EDIT_NOT_SAVED", message: "Your change could not be saved. Please try again." });
        }
        if (!saved) {
          return reply.code(429).send({
            code: "DAILY_LIMIT",
            message: `You have reached the limit of ${DAILY_EDIT_LIMIT} changes a day. Please try again tomorrow.`,
          });
        }

        const current = await currentEdits(request);
        const corrected = current.menu(shared.place, own ?? shared.menu);
        if (own) await repo.setMenu(corrected);
        const updatedDish = corrected.sections.flatMap((section) => section.items).find((item) => item.id === dish.id);
        return { menu: corrected, updatedDish, shared: true };
      }
    }

    const menu = await editableMenu(request, request.params.id, request.query.token);
    if (menu === "signin") {
      return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to correct a published menu." });
    }
    if (!menu && restaurantId && !(await authenticateRequest(request, verifyToken))) {
      return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to correct this menu for everyone." });
    }
    if (!menu) {
      return reply.code(404).send({ code: "NOT_FOUND", message: "Menu not found." });
    }

    let foundItem: any;
    let foundSectionIndex = -1;
    let foundItemIndex = -1;

    for (let sIdx = 0; sIdx < menu.sections.length; sIdx++) {
      const section = menu.sections[sIdx];
      if (!section) continue;
      const iIdx = section.items.findIndex((item) => item.id === request.params.dishId);
      if (iIdx !== -1) {
        foundItem = section.items[iIdx];
        foundSectionIndex = sIdx;
        foundItemIndex = iIdx;
        break;
      }
    }

    if (!foundItem || foundSectionIndex === -1 || foundItemIndex === -1) {
      return reply.code(404).send({ code: "DISH_NOT_FOUND", message: "Dish not found in this menu." });
    }

    const polished = await dishFeedbackPolisher.polishDishFeedback({
      dishName: foundItem.name || foundItem.originalName,
      dishDescription: foundItem.description,
      verdict,
      rawNote,
      targetModification,
    });

    const updatedDish = {
      ...foundItem,
      verdict,
      reason: polished.reason,
      reasonCa: polished.reasonCa,
      modificationNote: polished.modificationNote,
      modificationNoteCa: polished.modificationNoteCa,
      modifiableTo: targetModification,
      modifications: polished.modifications.length > 0 ? polished.modifications : foundItem.modifications,
    };

    const newSections = menu.sections.map((section, sIdx) => {
      if (sIdx !== foundSectionIndex) return section;
      return {
        ...section,
        items: section.items.map((item, iIdx) => (iIdx === foundItemIndex ? updatedDish : item)),
      };
    });

    const updatedMenu = {
      ...menu,
      sections: newSections,
    };

    await repo.setMenu(updatedMenu);

    return { menu: updatedMenu, updatedDish, shared: menu.status === "published" };
  });

  // Without an account, on purpose: whoever sees a false "vegan" must be able to say so.
  app.post<{
    Params: { id: string; dishId: string };
    Querystring: { token?: string };
    Body: unknown;
  }>("/v1/menus/:id/dishes/:dishId/report", { config: { rateLimit: { max: 20, timeWindow: "1 hour" } } }, async (request, reply) => {
    const parsed = dishReportRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "INVALID_REPORT", issues: parsed.error.issues });
    }
    const { verdict, note, restaurantId } = parsed.data;

    // The names come from the menu and not from the request, so a report is always about a real dish.
    const own =
      (await repo.getMenu(request.params.id, request.query.token ?? "")) ?? (await repo.getPublicMenu(request.params.id));
    const shared = !own && restaurantId
      ? await findSharedMenu(restaurantId, restaurantMenuCache, await currentEdits(request), knownRestaurants.get(restaurantId))
      : undefined;
    const menu = own ?? shared?.menu;
    const section = menu?.sections.find(({ items }) => items.some(({ id }) => id === request.params.dishId));
    const dish = section?.items.find(({ id }) => id === request.params.dishId);
    if (!menu || !section || !dish) {
      return reply.code(404).send({ code: "DISH_NOT_FOUND", message: "Dish not found in this menu." });
    }

    let saved: boolean;
    try {
      saved = await dishReports.add({
        placeId: restaurantId,
        placeName: menu.restaurantName || shared?.place.name || "",
        menuId: menu.id,
        menuUrl: menu.sourceUrl || undefined,
        section: section.name,
        dish: dish.originalName || dish.name,
        verdict,
        note: note.trim() || undefined,
      });
    } catch (error) {
      request.log.error({ error }, "Dish report could not be saved");
      return reply.code(503).send({ code: "REPORT_NOT_SAVED", message: "Your report could not be sent. Please try again." });
    }
    if (!saved) {
      return reply.code(429).send({ code: "DAILY_LIMIT", message: "We have received too many reports today. Please try again tomorrow." });
    }
    return reply.code(201).send({ success: true });
  });

  app.post<{
    Params: { id: string };
    Querystring: { token?: string };
    Body: unknown;
  }>("/v1/menus/:id/notes", { config: { rateLimit: { max: 15, timeWindow: "1 minute" } } }, async (request, reply) => {
    const parsed = restaurantNotesRequestSchema.safeParse(request.body);
    if (!parsed.success) {
      return reply.code(400).send({ code: "INVALID_NOTES", issues: parsed.error.issues });
    }

    const menu = await editableMenu(request, request.params.id, request.query.token);
    if (menu === "signin") {
      return reply.code(401).send({ code: "AUTH_REQUIRED", message: "Sign in to add notes to a published menu." });
    }
    if (!menu) {
      return reply.code(404).send({ code: "NOT_FOUND", message: "Menu not found." });
    }

    const polished = await dishFeedbackPolisher.polishRestaurantNotes(parsed.data.rawNotes);

    const updatedMenu = {
      ...menu,
      communityNotes: polished.communityNotes,
      communityNotesCa: polished.communityNotesCa,
    };

    await repo.setMenu(updatedMenu);

    return updatedMenu;
  });
}
