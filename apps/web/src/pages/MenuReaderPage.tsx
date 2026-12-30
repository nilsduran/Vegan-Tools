/**
 * @file MenuReaderPage.tsx
 * @description Interactive menu reader and restaurant exploration view.
 * Combines map browsing, restaurant details pane, manual and automated menu scanning (PDFs/photos),
 * menu caching, and dish classification rendering.
 */

import { useEffect, useRef, useState } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  FEATURED_RESTAURANTS,
  isPermanentlyClosedVenue,
  shortAddress,
  type MenuDraft,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import {
  ArrowLeft,
  LoaderCircle,
  MapPin,
  PlusCircle,
  Search,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import {
  createRestaurantMenuAnalysis,
  discoverMenuByUrl,
  discoverRestaurantMenu,
  getApproximateLocation,
  getCuratedChanges,
  getCuratedRestaurants,
  getRestaurantById,
  getRestaurantMenu,
  resolveRestaurant,
  searchRestaurants,
} from "../api";
import { MenuUpload } from "../components/MenuUpload";
import { PlaceForm } from "../components/PlaceForm";
import { MenuEditor } from "../components/MenuEditor";
import { followMenuDraft } from "../menu-polling";
import "../map.css";
import { CuisineGlyph } from "../components/CuisineGlyph";
import { DietTag } from "../components/DietTag";
import { Rating } from "../components/Rating";
import { getRestaurantDiet } from "@vegan-tools/domain";
import { RestaurantDetailPane } from "../components/RestaurantDetailPane";
import { getCuisineTags, OLD_FILTER_IDS, addCuisine, cuisineFilterIds, type CuisineMatch } from "../utils/cuisine";
import { RestaurantMap, getCuisineIcon } from "../components/RestaurantMap";
import { SearchTypeahead } from "../components/SearchTypeahead";
import { FilterPills, filterRestaurants } from "../components/FilterPills";
import { CuisineSuggestions } from "../components/CuisineSuggestions";
import { BottomSheet, type SnapPoint } from "../components/BottomSheet";
import { t, tx, useLanguage } from "../i18n";
import { useDocumentHead } from "../utils/seo";
import { formatDistance, calculateDistanceKm } from "../utils/distance";
import { getChosenCity } from "../utils/chosenCity";
import { getCustomRestaurants } from "../utils/restaurantCache";
import { generateSafeUUID } from "../utils/uuid";

function newSearchSessionToken() {
  return generateSafeUUID().replaceAll("-", "");
}

/** URL parameter that marks a menu as open, so the browser's Back button closes it. */
const MENU_PARAM = "menu";

/** Marks "Add the menu" as open on a phone, where it covers the map; Back closes it too. */
const UPLOAD_PARAM = "upload";

const PHONE_LAYOUT = "(max-width: 768px)";

const isPhoneLayout = () => window.matchMedia?.(PHONE_LAYOUT).matches ?? false;

function usePhoneLayout(): boolean {
  const [phone, setPhone] = useState(isPhoneLayout);
  useEffect(() => {
    const media = window.matchMedia?.(PHONE_LAYOUT);
    const update = () => setPhone(isPhoneLayout());
    media?.addEventListener?.("change", update);
    return () => media?.removeEventListener?.("change", update);
  }, []);
  return phone;
}

const FEATURED_LIST_LENGTH = 20;

/** The closest places first. Without a position they keep their order. */
/** How far around the search the filters look for cuisines. */
const ZONE_KM = 20;
/** Where a chosen cuisine is looked for when the featured places around have none. */
const CUISINE_RADIUS_M = 5000;

function nearestPlaces(
  places: RestaurantCandidate[],
  origin: { latitude: number; longitude: number } | undefined,
  length: number,
): RestaurantCandidate[] {
  if (!origin) return places.slice(0, length);
  const eastWest = Math.cos((origin.latitude * Math.PI) / 180);
  const distance = (place: RestaurantCandidate) =>
    Math.hypot(place.latitude - origin.latitude, (place.longitude - origin.longitude) * eastWest);
  return [...places].sort((a, b) => distance(a) - distance(b)).slice(0, length);
}

function sameRestaurant(left?: RestaurantCandidate, right?: RestaurantCandidate): boolean {
  if (!left || !right) return false;
  if (left.id && right.id && left.id === right.id) return true;
  const leftName = (left.name || "").trim().toLowerCase();
  const rightName = (right.name || "").trim().toLowerCase();
  const leftAddr = (left.address || "").trim().toLowerCase();
  const rightAddr = (right.address || "").trim().toLowerCase();
  return leftName === rightName && leftAddr === rightAddr;
}

export function MenuReaderPage() {
  useLanguage(); // Draws the page again when it changes.
  useDocumentHead({
    title: t("map"),
    description: t("mapSummary"),
    path: "/map",
    type: "website",
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const phoneLayout = usePhoneLayout();
  const navigate = useNavigate();
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState<MenuDraft>();
  /** Whose menu is open. It is not always the place selected on the map: a menu opens from the list too. */
  const [menuPlace, setMenuPlace] = useState<RestaurantCandidate>();
  const [error, setError] = useState("");
  const uploadSectionRef = useRef<HTMLElement>(null);
  // The home page sends what was typed there as ?q=.
  const [restaurantQuery, setRestaurantQuery] = useState(() => searchParams.get("q") ?? "");
  const appliedQuery = useRef(searchParams.get("q"));
  // The last text whose search has finished: until then, "not found" would be false.
  const [answeredQuery, setAnsweredQuery] = useState("");
  const [restaurantResults, setRestaurantResults] = useState<RestaurantCandidate[]>([]);
  const [curatedPins, setCuratedPins] = useState<RestaurantCandidate[]>(() =>
    FEATURED_RESTAURANTS.filter((r) => !isPermanentlyClosedVenue(r)),
  );
  const [selectedRestaurant, setSelectedRestaurant] = useState<RestaurantCandidate>();
  const [searchingRestaurants, setSearchingRestaurants] = useState(false);
  const [hoveredRestaurantId, setHoveredRestaurantId] = useState<string>();
  const [searchSubmitted, setSearchSubmitted] = useState(false);
  const [restaurantError, setRestaurantError] = useState("");
  const [activeFilters, setActiveFilters] = useState<string[]>(() => {
    const filterParam = searchParams.get("filter");
    return filterParam ? filterParam.split(",").filter(Boolean).map((id) => OLD_FILTER_IDS[id] ?? id) : [];
  });
  const [, setSearchSessionToken] = useState(newSearchSessionToken);
  const [approximateLocation, setApproximateLocation] = useState<{
    latitude: number;
    longitude: number;
  }>();
  const [userCoords, setUserCoords] = useState<{
    lat: number;
    lng: number;
  }>();
  const [hasRealGps, setHasRealGps] = useState(false);
  const [hasChosenCity, setHasChosenCity] = useState(false);
  // Search around the chosen city, until the person asks to be located.
  const searchOrigin =
    userCoords && (hasRealGps || !hasChosenCity)
      ? { latitude: userCoords.lat, longitude: userCoords.lng }
      : approximateLocation;
  const [mapCenterTarget, setMapCenterTarget] = useState<{
    lat: number;
    lng: number;
    zoom?: number;
  } | null>(null);
  const [loadedFromCache, setLoadedFromCache] = useState(false);
  const [isAddRestaurantOpen, setIsAddRestaurantOpen] = useState(false);

  const draftId = draft?.id;
  const editToken = draft?.editToken;
  const draftStatus = draft?.status;
  const [sheetSnapPoint, setSheetSnapPoint] = useState<SnapPoint>(() =>
    searchParams.get("place") ? "half" : "collapsed",
  );
  // Starts empty so a link that opens the map on a place (?place=…) resolves it on the first render.
  const previousPlaceIdRef = useRef<string | null>(null);

  const handleSelectRestaurant = (restaurant?: RestaurantCandidate, options: { closingMenu?: boolean } = {}) => {
    if (restaurant?.placeType === "city") {
      // Geographic navigation: fly immediately to the city and search restaurants there
      setSelectedRestaurant(undefined);
      setMapCenterTarget({ lat: restaurant.latitude, lng: restaurant.longitude, zoom: 13 });
      setSheetSnapPoint("half");
      void handleSearchArea({ lat: restaurant.latitude, lng: restaurant.longitude }, 5000);
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.delete("place");
        return next;
      });
      return;
    }

    setSelectedRestaurant(restaurant);
    if (restaurant) {
      setSheetSnapPoint("half");
    }
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (restaurant) {
        next.set("place", restaurant.id);
      } else {
        next.delete("place");
      }
      if (options.closingMenu) next.delete(MENU_PARAM);
      return next;
    }, { replace: Boolean(options.closingMenu) });
  };

  // Synchronize active filters with URL query parameter. Replaces the entry: a filter is not a
  // place to go back to, and pushing on mount made Back stay on /map the first time.
  useEffect(() => {
    const wanted = activeFilters.join(",");
    if ((searchParams.get("filter") ?? "") === wanted) return;
    setSearchParams((prev) => {
      const next = new URLSearchParams(prev);
      if (activeFilters.length > 0) {
        next.set("filter", wanted);
      } else {
        next.delete("filter");
      }
      return next;
    }, { replace: true });
  }, [activeFilters, setSearchParams]);

  // Fetch approximate location and preload curated nearby pins strictly for the map canvas
  useEffect(() => {
    let cancelled = false;
    // A city chosen on the home page arrives as ?near=lat,lng and wins over the IP guess.
    const [nearLat, nearLng] = (searchParams.get("near") ?? "").split(",").map(Number);
    const near =
      Number.isFinite(nearLat) && Number.isFinite(nearLng) && (nearLat !== 0 || nearLng !== 0)
        ? { latitude: nearLat!, longitude: nearLng! }
        : (getChosenCity() ?? null);
    setHasChosenCity(Boolean(near));
    const loadCuratedPins = async () => {
      try {
        if (near && !searchParams.has("place")) setMapCenterTarget({ lat: near.latitude, lng: near.longitude, zoom: 13 });
        const loc = near ?? (await getApproximateLocation().catch(() => null));
        if (cancelled) return;
        if (loc) {
          setApproximateLocation(loc);
        }
        const [curated, changes] = await Promise.all([
          getCuratedRestaurants(loc ? { latitude: loc.latitude, longitude: loc.longitude } : undefined),
          getCuratedChanges().catch(() => ({ closed: [] as string[], restaurants: [] as RestaurantCandidate[] })),
        ]);
        if (cancelled) return;
        // The place of a link was opened from the copy in the app.
        setSelectedRestaurant((open) =>
          open && changes.closed.includes(open.id) ? undefined : (changes.restaurants.find((r) => r.id === open?.id) ?? open),
        );
        if (curated.length > 0 || changes.closed.length > 0 || changes.restaurants.length > 0) {
          const upToDate = [...curated, ...changes.restaurants];
          const replacedIds = new Set([...upToDate.map((c) => c.id), ...changes.closed]);
          const merged = [
            ...new Map(upToDate.map((c) => [c.id, c])).values(),
            ...FEATURED_RESTAURANTS.filter((f) => !replacedIds.has(f.id)),
          ].filter((r) => !isPermanentlyClosedVenue(r));
          setCuratedPins(merged);
        }
      } catch {
        // Fallback silently and retain bundled FEATURED_RESTAURANTS
      }
    };
    void loadCuratedPins();
    return () => {
      cancelled = true;
    };
  }, []);

  const handleRestaurantEdited = (updated: RestaurantCandidate, closed: boolean) => {
    const apply = (list: RestaurantCandidate[]) =>
      list.flatMap((r) => (r.id !== updated.id ? [r] : closed ? [] : [updated]));
    setCuratedPins(apply);
    setRestaurantResults(apply);
    if (closed) handleSelectRestaurant(undefined);
    else setSelectedRestaurant((prev) => (prev?.id === updated.id ? updated : prev));
  };

  const [openingMenuRestaurantId, setOpeningMenuRestaurantId] = useState<string>();

  // An open menu is a history entry (?menu=1): the browser's Back button closes it, as the page's
  // own "Back to map" button does.
  const menuEntryPushedRef = useRef(false);
  const menuOpeningRef = useRef(false);
  const menuClosingRef = useRef(false);
  const menuParamOpen = searchParams.has(MENU_PARAM);

  const uploadOpen = searchParams.has(UPLOAD_PARAM);
  const uploadEntryPushedRef = useRef(false);

  const showUpload = () => {
    if (!isPhoneLayout()) {
      uploadSectionRef.current?.scrollIntoView?.({ behavior: "smooth" });
      return;
    }
    uploadEntryPushedRef.current = true;
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.set(UPLOAD_PARAM, "1");
      return params;
    });
  };

  const closeUpload = () => {
    if (uploadEntryPushedRef.current) {
      uploadEntryPushedRef.current = false;
      navigate(-1);
      return;
    }
    setSearchParams((prev) => {
      const params = new URLSearchParams(prev);
      params.delete(UPLOAD_PARAM);
      return params;
    }, { replace: true });
  };

  useEffect(() => {
    if (!uploadOpen) return;
    if (isPhoneLayout()) uploadSectionRef.current?.focus();
    else uploadSectionRef.current?.scrollIntoView?.();
  }, [uploadOpen]);

  // The pages chosen for one place are not the menu of the next one.
  const filesPlaceRef = useRef(selectedRestaurant?.id);
  useEffect(() => {
    if (filesPlaceRef.current && filesPlaceRef.current !== selectedRestaurant?.id) setFiles([]);
    filesPlaceRef.current = selectedRestaurant?.id;
  }, [selectedRestaurant?.id]);

  const resetMenuState = () => {
    setDraft(undefined);
    setFiles([]);
    setLoadedFromCache(false);
  };

  const openDraft = (next: MenuDraft, place?: RestaurantCandidate) => {
    setDraft(next);
    setMenuPlace(place);
    if (!menuParamOpen && !menuOpeningRef.current) {
      menuOpeningRef.current = true;
      menuEntryPushedRef.current = true;
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        params.set(MENU_PARAM, "1");
        params.delete(UPLOAD_PARAM);
        return params;
      }, { replace: uploadOpen }); // Back from the menu goes to the map, not to the upload form.
      uploadEntryPushedRef.current = false;
    }
  };

  const closeMenu = () => {
    resetMenuState();
    if (!menuParamOpen) return;
    menuClosingRef.current = true;
    if (menuEntryPushedRef.current) {
      menuEntryPushedRef.current = false;
      navigate(-1);
    } else {
      setSearchParams((prev) => {
        const params = new URLSearchParams(prev);
        params.delete(MENU_PARAM);
        return params;
      }, { replace: true });
    }
  };

  // The latest one: the callers below wait for the menu search, or for the map to come back.
  const showUploadRef = useRef(showUpload);
  showUploadRef.current = showUpload;

  const selectRestaurant = async (restaurant: RestaurantCandidate) => {
    setOpeningMenuRestaurantId(restaurant.id);
    setError("");

    try {
      // 1. Check cached menu from API
      const menu = await getRestaurantMenu(restaurant.id);
      if (menu && menu.sections && menu.sections.length > 0) {
        setLoadedFromCache(true);
        openDraft(menu, restaurant);
        return;
      }

      // 2. Try online discovery via official website
      const resolved = await resolveRestaurant(restaurant);
      if (resolved.websiteUrl) {
        const cachedOrDiscovered = await discoverRestaurantMenu(resolved, resolved.websiteUrl);
        if (cachedOrDiscovered) {
          if (cachedOrDiscovered.status === "ready" && (cachedOrDiscovered.sections?.length ?? 0) > 0) {
            setLoadedFromCache(true);
            openDraft(cachedOrDiscovered, restaurant);
            return;
          }
          if (cachedOrDiscovered.status === "processing") {
            setLoadedFromCache(false);
            openDraft(cachedOrDiscovered, restaurant);
            return;
          }
        }
      }
    } catch {
      // Allow manual file upload if menu discovery is unavailable
    } finally {
      setOpeningMenuRestaurantId(undefined);
    }

    if (selectedRestaurant?.id !== restaurant.id) handleSelectRestaurant(restaurant);
    // After the restaurant is in the URL: two changes at once would keep only the last one.
    window.setTimeout(() => showUploadRef.current(), 100);
  };

  // Closing a restaurant (its cross, Back or a closure report) leaves the full-height panel with
  // nothing in it on a phone: go back to the results, or to the search bar alone.
  const hadSelectionRef = useRef(false);
  useEffect(() => {
    if (hadSelectionRef.current && !selectedRestaurant) {
      const hasResults = restaurantResults.length > 0;
      setSheetSnapPoint((snap) => (snap === "collapsed" ? snap : hasResults ? "half" : "collapsed"));
    }
    hadSelectionRef.current = Boolean(selectedRestaurant);
  }, [selectedRestaurant]);

  // Handle URL deep-linking and browser back/forward buttons
  useEffect(() => {
    const rawPlaceId = searchParams.get("place");
    const autoScan = searchParams.get("scan") === "true";
    if (!rawPlaceId) {
      if (selectedRestaurant) {
        setSelectedRestaurant(undefined);
      }
      previousPlaceIdRef.current = null;
      return;
    }

    // Links leave out the "featured-" prefix that some curated ids have, so ids are compared without it.
    const withoutPrefix = (id: string) => id.replace(/^featured-/, "");
    const cleanId = withoutPrefix(rawPlaceId);
    if (rawPlaceId !== cleanId) {
      setSearchParams((prev) => {
        const next = new URLSearchParams(prev);
        next.set("place", cleanId);
        return next;
      }, { replace: true });
    }

    if (previousPlaceIdRef.current === cleanId) return;
    previousPlaceIdRef.current = cleanId;

    if (selectedRestaurant && withoutPrefix(selectedRestaurant.id) === cleanId) {
      if (autoScan && !draft) {
        void selectRestaurant(selectedRestaurant);
      }
      return;
    }

    const match =
      restaurantResults.find((r) => withoutPrefix(r.id) === cleanId) ||
      curatedPins.find((r) => withoutPrefix(r.id) === cleanId);
    if (match) {
      setSelectedRestaurant(match);
      setSheetSnapPoint("half");
      if (autoScan) {
        void selectRestaurant(match);
      }
    } else {
      // If not yet loaded in local pins, fetch candidate directly from API
      void getRestaurantById(cleanId).then((candidate) => {
        if (candidate) {
          setSelectedRestaurant(candidate);
          setSheetSnapPoint("half");
          if (autoScan) {
            void selectRestaurant(candidate);
          }
        }
      });
    }
  }, [searchParams, restaurantResults, curatedPins, selectedRestaurant, setSearchParams]);

  useEffect(() => {
    // Once each: a search that was cleared must not come back with the next change of address.
    const qParam = searchParams.get("q");
    if (qParam && qParam !== appliedQuery.current) setRestaurantQuery(qParam);
    appliedQuery.current = qParam;
  }, [searchParams]);

  // Debounced unified real-time search
  useEffect(() => {
    const query = restaurantQuery.trim();
    if (query.length < 2 || selectedRestaurant || searchSubmitted) {
      return;
    }
    const controller = new AbortController();
    searchTurn.current++;
    const timeout = window.setTimeout(async () => {
      setSearchingRestaurants(true);
      try {
        const results = await searchRestaurants(query, {
          latitude: searchOrigin?.latitude,
          longitude: searchOrigin?.longitude,
          signal: controller.signal,
        });
        if (!controller.signal.aborted) {
          const customMatches = getCustomRestaurants().filter((c) =>
            c.name.toLowerCase().includes(query.toLowerCase()) ||
            (c.address && c.address.toLowerCase().includes(query.toLowerCase())),
          );
          const safe = Array.isArray(results) ? results : [];
          const merged = [...customMatches.filter((cm) => !safe.some((s) => s.id === cm.id)), ...safe];
          setRestaurantResults(merged);
          if (merged.length === 0) {
            setRestaurantError(tx("No matching restaurant was found. Try adding a city or area."));
            setSheetSnapPoint("half");
          } else {
            setRestaurantError("");
            setSheetSnapPoint("half");
          }
        }
      } catch {
        if (!controller.signal.aborted) {
          const customMatches = getCustomRestaurants().filter((c) =>
            c.name.toLowerCase().includes(query.toLowerCase()) ||
            (c.address && c.address.toLowerCase().includes(query.toLowerCase())),
          );
          setRestaurantResults(customMatches);
          if (customMatches.length === 0) {
            setRestaurantError(tx("No matching restaurant was found. Try adding a city or area."));
          } else {
            setRestaurantError("");
          }
          setSheetSnapPoint("half");
        }
      } finally {
        if (!controller.signal.aborted) {
          setSearchingRestaurants(false);
          setAnsweredQuery(query);
        }
      }
    }, 300);
    return () => {
      window.clearTimeout(timeout);
      controller.abort();
    };
  }, [
    restaurantQuery,
    selectedRestaurant,
    searchOrigin?.latitude,
    searchOrigin?.longitude,
    searchSubmitted,
  ]);

  // Only the latest of the searches started by hand may show what it finds.
  const searchTurn = useRef(0);

  const executeSearch = async (forcedQuery?: string) => {
    const query = (forcedQuery ?? restaurantQuery).trim();
    if (query.length < 2) return;
    const turn = ++searchTurn.current;
    setSearchingRestaurants(true);
    setSearchSubmitted(true);
    try {
      const results = await searchRestaurants(query, {
        latitude: searchOrigin?.latitude,
        longitude: searchOrigin?.longitude,
      });
      const customMatches = getCustomRestaurants().filter((c) =>
        c.name.toLowerCase().includes(query.toLowerCase()) ||
        (c.address && c.address.toLowerCase().includes(query.toLowerCase())),
      );
      if (turn !== searchTurn.current) return;
      const safe = Array.isArray(results) ? results : [];
      const merged = [...customMatches.filter((cm) => !safe.some((s) => s.id === cm.id)), ...safe];
      setRestaurantResults(merged);
      if (merged.length === 0) {
        setRestaurantError(tx("No matching restaurant was found. Try adding a city or area."));
        setSheetSnapPoint("half");
      } else {
        setRestaurantError("");
        setSheetSnapPoint("half");
      }
    } catch {
      if (turn !== searchTurn.current) return;
      const customMatches = getCustomRestaurants().filter((c) =>
        c.name.toLowerCase().includes(query.toLowerCase()) ||
        (c.address && c.address.toLowerCase().includes(query.toLowerCase())),
      );
      setRestaurantResults(customMatches);
      if (customMatches.length === 0) {
        setRestaurantError(tx("Restaurant search failed."));
      } else {
        setRestaurantError("");
      }
      setSheetSnapPoint("half");
    } finally {
      if (turn === searchTurn.current) setSearchingRestaurants(false);
      setAnsweredQuery(query);
    }
  };

  /** A cuisine picked while typing: filter by it, and look around when the zone has none of it. */
  const chooseCuisine = (match: CuisineMatch) => {
    const ids = cuisineFilterIds(match);
    const known = [...curatedPins.filter((r) => r.isFeatured && !isPermanentlyClosedVenue(r))];
    const inZone = searchOrigin
      ? filterRestaurants(known, ids).some(
          (r) => calculateDistanceKm({ lat: searchOrigin.latitude, lng: searchOrigin.longitude }, { lat: r.latitude, lng: r.longitude }) * 1000 <= CUISINE_RADIUS_M,
        )
      : filterRestaurants(known, ids).length > 0;
    searchTurn.current++;
    setSearchingRestaurants(false);
    setRestaurantQuery("");
    setRestaurantResults([]);
    setSearchSubmitted(false);
    setRestaurantError("");
    setActiveFilters((current) => addCuisine(current, match));
    setSheetSnapPoint("half");
    if (!inZone && searchOrigin) {
      void handleSearchArea({ lat: searchOrigin.latitude, lng: searchOrigin.longitude }, CUISINE_RADIUS_M);
    }
  };

  const handleSearchArea = async (
    center: { lat: number; lng: number },
    radius: number,
    bbox?: [number, number, number, number],
  ) => {
    const turn = ++searchTurn.current;
    setSearchingRestaurants(true);
    setSearchSubmitted(true);
    try {
      const results = await searchRestaurants("restaurant", {
        latitude: center.lat,
        longitude: center.lng,
        radius,
        bbox,
      });
      if (turn !== searchTurn.current) return;
      const safe = Array.isArray(results) ? results : [];
      const customMatches = getCustomRestaurants().filter((c) => {
        if (typeof c.latitude !== "number" || typeof c.longitude !== "number") return false;
        if (bbox) {
          return (
            c.longitude >= bbox[0] &&
            c.latitude >= bbox[1] &&
            c.longitude <= bbox[2] &&
            c.latitude <= bbox[3]
          );
        }
        const distKm = calculateDistanceKm(center, { lat: c.latitude, lng: c.longitude });
        return distKm * 1000 <= radius;
      });
      const merged = [...safe, ...customMatches.filter((cm) => !safe.some((s) => s.id === cm.id))];
      setRestaurantResults(merged);
      setSheetSnapPoint("half");
      if (merged.length === 0) {
        setRestaurantError(tx("No matching restaurant was found in this area."));
      } else {
        setRestaurantError("");
      }
    } catch {
      if (turn !== searchTurn.current) return;
      const customMatches = getCustomRestaurants().filter((c) => {
        if (typeof c.latitude !== "number" || typeof c.longitude !== "number") return false;
        if (bbox) {
          return (
            c.longitude >= bbox[0] &&
            c.latitude >= bbox[1] &&
            c.longitude <= bbox[2] &&
            c.latitude <= bbox[3]
          );
        }
        const distKm = calculateDistanceKm(center, { lat: c.latitude, lng: c.longitude });
        return distKm * 1000 <= radius;
      });
      setRestaurantResults(customMatches);
      if (customMatches.length === 0) {
        setRestaurantError(tx("No matching restaurant was found in this area."));
      } else {
        setRestaurantError("");
      }
      setSheetSnapPoint("half");
    } finally {
      if (turn === searchTurn.current) setSearchingRestaurants(false);
    }
  };

  /** Whose menu the person is giving: when a reading has failed, that of the place it was for. */
  const givenPlace = (draft && menuPlace) || selectedRestaurant;

  const readFiles = async (chosen: File[]) => {
    setError("");
    try {
      const reading = await createRestaurantMenuAnalysis(chosen, givenPlace);
      setLoadedFromCache(false);
      openDraft(reading, givenPlace);
    } catch (readingError) {
      setError(readingError instanceof Error ? tx(readingError.message) : tx("Analysis failed."));
    }
  };

  const readLink = async (url: string) => {
    setError("");
    try {
      const found = await discoverMenuByUrl(url, givenPlace);
      if (found.status === "processing" || found.sections.length > 0) {
        setLoadedFromCache(found.status === "ready");
        openDraft(found, draft ? menuPlace : undefined);
      } else {
        setError(tx(found.error ?? "The website menu was found, but no dishes could be extracted. Upload the PDF or menu photos instead."));
      }
    } catch (readingError) {
      setError(
        readingError instanceof Error
          ? tx(readingError.message)
          : tx("The restaurant website did not return an HTML page or PDF menu."),
      );
    }
  };

  useEffect(() => {
    if (!draft || !editToken || draftStatus !== "processing") return;
    let cancelled = false;
    // The person may have closed this menu, or opened another one, in the meantime.
    const show = (next: MenuDraft) => setDraft((prev) => (prev?.id === next.id ? next : prev));
    void followMenuDraft(draft, () => cancelled, show).then((finished) => {
      if (!cancelled) show(finished);
    });
    return () => {
      cancelled = true;
    };
  }, [draftId, draftStatus, editToken]);

  // Keep the open menu and the ?menu entry in step: Back (or Forward past it) closes the menu,
  // and a reload or a shared link with ?menu but no menu in memory drops the parameter.
  useEffect(() => {
    if (menuParamOpen) {
      menuOpeningRef.current = false;
      if (!draft && !menuClosingRef.current) {
        setSearchParams((prev) => {
          const params = new URLSearchParams(prev);
          params.delete(MENU_PARAM);
          return params;
        }, { replace: true });
      }
      return;
    }
    menuClosingRef.current = false;
    if (menuOpeningRef.current) return;
    if (draft) {
      menuEntryPushedRef.current = false;
      resetMenuState();
    }
  }, [menuParamOpen, draft, setSearchParams]);

  if (draft && draft.status === "failed" && draft.sections.length === 0) {
    return (
      <div className="page menu-view-page menu-missing">
        <button type="button" className="back-to-search-btn" onClick={closeMenu}>
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{tx("Back to map")}</span>
        </button>
        <h1>{draft.restaurantName || givenPlace?.name || tx("Menu")}</h1>
        <MenuUpload
          title={tx("We do not have the menu yet")}
          files={files}
          onFilesChange={setFiles}
          onReadFiles={readFiles}
          onReadLink={readLink}
          error={
            error ||
            (draft.error
              ? tx(draft.error)
              : tx("No readable menu page or PDF was found on the restaurant website. Upload the menu instead."))
          }
        />
      </div>
    );
  }


  if (draft && (draft.status === "processing" || draft.sections?.length > 0)) {
    return (
      <div className="page menu-view-page">
        <button
          type="button"
          className="back-to-search-btn"
          onClick={closeMenu}
        >
          <ArrowLeft size={16} />
          <span>{tx("Back to map")}</span>
        </button>
        <MenuEditor
          initialMenu={draft}
          restaurantId={menuPlace?.id}
          onUpdateMenu={(updated) => setDraft(updated)}
          cached={loadedFromCache}
          onEditSources={() => {
            const currentRestaurant = selectedRestaurant;
            if (draft.status === "processing" && currentRestaurant) {
              resetMenuState();
              menuEntryPushedRef.current = false;
              menuClosingRef.current = true;
              handleSelectRestaurant(currentRestaurant, { closingMenu: true });
            } else {
              closeMenu();
            }
            window.setTimeout(() => {
              showUploadRef.current();
            }, 100);
          }}
        />
      </div>
    );
  }

  const filteredResults = filterRestaurants(
    restaurantResults.filter((r) => !isPermanentlyClosedVenue(r)),
    activeFilters,
  );
  // Before a search the map shows featured places only; the rest of the catalogue appears by searching.
  const filteredCurated = filterRestaurants(
    curatedPins.filter((r) => r.isFeatured && !isPermanentlyClosedVenue(r)),
    activeFilters,
  );
  // The zone, for the cuisines the filters offer: what was searched, or the featured places around.
  const openFeatured = curatedPins.filter((r) => r.isFeatured && !isPermanentlyClosedVenue(r));
  const nearby = searchOrigin
    ? openFeatured.filter(
        (r) => calculateDistanceKm({ lat: searchOrigin.latitude, lng: searchOrigin.longitude }, { lat: r.latitude, lng: r.longitude }) <= ZONE_KM,
      )
    : [];
  const zonePlaces =
    restaurantResults.length > 0
      ? restaurantResults.filter((r) => !isPermanentlyClosedVenue(r))
      : searchOrigin
        ? nearby
        : openFeatured;
  const baseDisplayedRestaurants =
    restaurantResults.length > 0
      ? [
          ...filteredResults,
          ...filteredCurated.filter(
            (c) => !filteredResults.some((r) => r.id === c.id),
          ),
        ]
      : filteredCurated;
  const displayedMapRestaurants =
    selectedRestaurant && !baseDisplayedRestaurants.some((r) => r.id === selectedRestaurant.id)
      ? [selectedRestaurant, ...baseDisplayedRestaurants]
      : baseDisplayedRestaurants;

  // Next to the map there is room for a list, so it starts with the featured places.
  const showsFeatured =
    !phoneLayout && filteredResults.length === 0 && !searchSubmitted && restaurantQuery.trim().length < 2;
  const listedRestaurants = showsFeatured
    ? nearestPlaces(filteredCurated, searchOrigin, FEATURED_LIST_LENGTH)
    : filteredResults;
  const hiddenByFilters =
    activeFilters.length > 0 && listedRestaurants.length === 0 && (showsFeatured || restaurantResults.length > 0);
  const waitingForSearch =
    searchingRestaurants || (restaurantQuery.trim().length >= 2 && restaurantQuery.trim() !== answeredQuery);

  return (
    <div className="page fullscreen-map-page">
      <div className="map-view-hero">
        <BottomSheet
          snapPoint={sheetSnapPoint}
          onSnapChange={setSheetSnapPoint}
          isCompact={!selectedRestaurant && !hiddenByFilters && listedRestaurants.length === 0 && !restaurantQuery.trim() && !searchSubmitted}
          allowDrag={Boolean(selectedRestaurant || filteredResults.length > 0 || searchingRestaurants || searchSubmitted || restaurantQuery.trim().length >= 2)}
          className={selectedRestaurant && listedRestaurants.length > 0 ? "has-split-pane" : ""}
          ariaLabel={tx("Search restaurants")}
          header={
            <div className="sidebar-search-header">
              <SearchTypeahead
                query={restaurantQuery}
                onQueryChange={(val) => {
                  setRestaurantQuery(val);
                  if (val.trim().length === 0) {
                    setRestaurantResults([]);
                    setSheetSnapPoint("collapsed");
                  }
                  if (selectedRestaurant) {
                    handleSelectRestaurant(undefined);
                  }
                  setSearchSubmitted(false);
                }}
                loading={searchingRestaurants}
                onSubmitSearch={(q) => {
                  void executeSearch(q);
                }}
                // The cross only appears while there is text, and it erases the search. The detail
                // pane and the filters have their own close and clear buttons.
                onClear={() => {
                  if (selectedRestaurant) handleSelectRestaurant(undefined);
                  setRestaurantQuery("");
                  setRestaurantResults([]);
                  setSearchSubmitted(false);
                  setRestaurantError("");
                  setSheetSnapPoint("collapsed");
                }}
              />

              <CuisineSuggestions query={restaurantQuery} onChoose={chooseCuisine} />

              <FilterPills
                activeFilters={activeFilters}
                places={zonePlaces}
                onToggleFilter={(filterId) => {
                  if (filteredResults.length > 0) {
                    setSheetSnapPoint((prev) => (prev === "collapsed" ? "half" : prev));
                  }
                  setActiveFilters((current) =>
                    current.includes(filterId)
                      ? current.filter((id) => id !== filterId)
                      : [...current, filterId],
                  );
                }}
                onClearFilters={() => setActiveFilters([])}
                onExpandChange={(isExpanded) => {
                  if (isExpanded) {
                    setSheetSnapPoint("half");
                  }
                }}
              />

              {restaurantError && filteredResults.length > 0 && (
                <div className="sidebar-error error-banner">{tx(restaurantError)}</div>
              )}
            </div>
          }
        >
          {(() => {
            const resultsListSource = listedRestaurants;
            if (!selectedRestaurant && resultsListSource.length === 0) {
              if (hiddenByFilters) {
                return (
                  <div className="sidebar-empty-state">
                    <p>{tx("No places with these filters.")}</p>
                    <button type="button" className="secondary-button" onClick={() => setActiveFilters([])}>
                      {tx("Reset filters")}
                    </button>
                  </div>
                );
              }
              if (waitingForSearch) {
                return (
                  <div className="sidebar-empty-state">
                    <p>{tx("Searching restaurants…")}</p>
                  </div>
                );
              }
              if (restaurantQuery.trim().length >= 2 || searchSubmitted) {
                return (
                  <div className="sidebar-empty-state">
                    <p>
                      {tx("No matching restaurant was found. Try adding a city or area.")}
                    </p>
                    <p>
                      {tx("Can't find your restaurant? Add it")}
                    </p>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setIsAddRestaurantOpen(true)}
                    >
                      <PlusCircle size={16} aria-hidden="true" />
                      <span>{tx("Add restaurant manually")}</span>
                    </button>
                  </div>
                );
              }
              return null;
            }

            const resultsListView = (
              <div className="sidebar-results-list">
                {showsFeatured && <h2>{tx("Featured")}</h2>}
                {resultsListSource.length > 0 ? (
                  <ul className="restaurant-results">
                    {resultsListSource.map((restaurant) => {
                      const distanceStr = formatDistance(
                        userCoords || (approximateLocation ? { lat: approximateLocation.latitude, lng: approximateLocation.longitude } : undefined),
                        { lat: restaurant.latitude, lng: restaurant.longitude },
                      );

                      const isCity = restaurant.placeType === "city";
                      const diet = isCity ? undefined : getRestaurantDiet(restaurant);

                      // For the keyboard and screen readers. It has no action of its own: its click reaches the row.
                      const name = <strong><button type="button" className="result-open">{restaurant.name}</button></strong>;

                      return (
                        <li
                          key={restaurant.id}
                          className={selectedRestaurant && sameRestaurant(restaurant, selectedRestaurant) ? "active clickable" : "clickable"}
                          onClick={() => handleSelectRestaurant(restaurant)}
                          onMouseEnter={() => setHoveredRestaurantId(restaurant.id)}
                          onMouseLeave={() => setHoveredRestaurantId(undefined)}
                        >
                          {isCity ? (
                            <div className="city-navigation-item">
                              <MapPin size={20} aria-hidden="true" />
                              <div>
                                {name}
                                <span className="result-details">{restaurant.address && restaurant.address !== restaurant.name ? restaurant.address.replace(`${restaurant.name}, `, "") : tx("Explore area")}</span>
                              </div>
                            </div>
                          ) : (
                            <>
                              {restaurant.imageUrl ? (
                                <img src={restaurant.imageUrl} alt="" loading="lazy" />
                              ) : (
                                <span className="result-drawing"><CuisineGlyph name={getCuisineIcon(restaurant)} size={40} /></span>
                              )}
                              <div className="result-text">
                                <div className="result-name">
                                  {name}
                                  {restaurant.rating ? <Rating value={restaurant.rating} /> : null}
                                </div>
                                <span className="result-details">
                                  {[getCuisineTags(restaurant).slice(0, 1).map((c) => tx(c.label))[0], distanceStr, shortAddress(restaurant.address)]
                                    .filter(Boolean)
                                    .join(" · ")}
                                </span>
                                <div className="place-actions">
                                  {diet && <DietTag diet={diet} />}
                                  <button
                                    type="button"
                                    className="text-button"
                                    disabled={searchingRestaurants || openingMenuRestaurantId === restaurant.id}
                                    onClick={(e) => {
                                      e.stopPropagation();
                                      void selectRestaurant(restaurant);
                                    }}
                                  >
                                    {openingMenuRestaurantId === restaurant.id ? (
                                      <LoaderCircle className="spin" size={16} aria-hidden="true" />
                                    ) : (
                                      <Utensils size={16} aria-hidden="true" />
                                    )}
                                    <span>{tx("Menu")}</span>
                                  </button>
                                </div>
                              </div>
                            </>
                          )}
                        </li>
                      );
                    })}
                    <li className="add-restaurant-prompt-item">
                      <button type="button" onClick={() => setIsAddRestaurantOpen(true)}>
                        <PlusCircle size={16} aria-hidden="true" />
                        <span>{tx("Don't see what you're looking for? Add restaurant manually")}</span>
                      </button>
                    </li>
                  </ul>
                ) : null}
              </div>
            );

            if (selectedRestaurant && resultsListSource.length > 0) {
              return (
                <div className="desktop-split-pane-layout">
                  <div className="desktop-split-results">
                    {resultsListView}
                  </div>
                  <div className="desktop-split-detail">
                    <RestaurantDetailPane
                      restaurant={selectedRestaurant}
                      userCoords={userCoords}
                      hasRealGps={hasRealGps}
                      onClose={() => handleSelectRestaurant(undefined)}
                      onUpdateRestaurant={handleRestaurantEdited}
                      onOpenMenu={(r) => void selectRestaurant(r)}
                      onUploadMenu={showUpload}
                    />
                  </div>
                </div>
              );
            }

            if (selectedRestaurant) {
              return (
                <RestaurantDetailPane
                  restaurant={selectedRestaurant}
                  userCoords={userCoords}
                  hasRealGps={hasRealGps}
                  onClose={() => handleSelectRestaurant(undefined)}
                  onUpdateRestaurant={handleRestaurantEdited}
                  onOpenMenu={(r) => void selectRestaurant(r)}
                  onUploadMenu={showUpload}
                />
              );
            }

            return resultsListView;
          })()}
        </BottomSheet>

        <div className="map-fullscreen-canvas">
          <RestaurantMap
            restaurants={displayedMapRestaurants}
            selectedRestaurant={selectedRestaurant}
            hoveredRestaurantId={hoveredRestaurantId}
            mapCenterTarget={mapCenterTarget}
            onSelectRestaurant={(restaurant) => {
              handleSelectRestaurant(restaurant);
            }}
            onOpenMenu={(restaurant) => {
              void selectRestaurant(restaurant);
            }}
            onSearchArea={handleSearchArea}
            onUserCoordsChange={(coords, isReal) => {
              setUserCoords(coords);
              if (isReal) setHasRealGps(true);
            }}
            onMapClick={() => {
              setSheetSnapPoint("collapsed");
            }}
          />
        </div>
      </div>

      <section
        className={`map-menu-upload ${uploadOpen ? "open" : ""}`}
        ref={uploadSectionRef}
        tabIndex={-1}
        aria-label={tx("Add the menu")}
        onKeyDown={(event) => {
          if (event.key === "Escape" && uploadOpen) closeUpload();
        }}
      >
        <button type="button" className="sheet-close" onClick={closeUpload} aria-label={tx("Close")}>
          <X size={24} aria-hidden="true" />
        </button>
        <MenuUpload
          title={tx("Add the menu")}
          placeName={selectedRestaurant?.name}
          files={files}
          onFilesChange={setFiles}
          onReadFiles={readFiles}
          onReadLink={readLink}
          error={error}
        />
      </section>

      {isAddRestaurantOpen && (
        <PlaceForm
          initialName={restaurantQuery.trim()}
          onClose={() => setIsAddRestaurantOpen(false)}
          onSaved={(newRestaurant) => {
            setRestaurantResults((prev) => [
              newRestaurant,
              ...prev.filter((r) => r.id !== newRestaurant.id),
            ]);
            handleSelectRestaurant(newRestaurant);
            setMapCenterTarget({
              lat: newRestaurant.latitude,
              lng: newRestaurant.longitude,
              zoom: 16,
            });
            setSheetSnapPoint("half");
            if (newRestaurant.websiteUrl) {
              void selectRestaurant(newRestaurant);
            }
          }}
        />
      )}
    </div>
  );
}
