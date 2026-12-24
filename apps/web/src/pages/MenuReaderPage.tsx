/**
 * @file MenuReaderPage.tsx
 * @description Interactive menu reader and restaurant exploration view.
 * Combines map browsing, restaurant details pane, manual and automated menu scanning (PDFs/photos),
 * menu caching, and dish classification rendering.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { useNavigate, useSearchParams } from "react-router-dom";
import {
  findCuratedMenu,
  FEATURED_RESTAURANTS,
  isPermanentlyClosedVenue,
  shortAddress,
  type MenuDraft,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import {
  AlertCircle,
  ArrowLeft,
  Camera,
  Clock,
  ExternalLink,
  FileImage,
  FileText,
  Globe,
  Images,
  LoaderCircle,
  MapPin,
  Navigation,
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
  getMenuDraft,
  getRestaurantById,
  getRestaurantMenu,
  resolveRestaurant,
  searchRestaurants,
} from "../api";
import { AddRestaurantModal } from "../components/AddRestaurantModal";
import { MenuEditor } from "../components/MenuEditor";
import { RestaurantDetailPane, getDietBadge } from "../components/RestaurantDetailPane";
import { RestaurantMap, getCuisineIcon } from "../components/RestaurantMap";
import { SearchTypeahead } from "../components/SearchTypeahead";
import { FilterPills, filterRestaurants } from "../components/FilterPills";
import { BottomSheet, type SnapPoint } from "../components/BottomSheet";
import { t, tx, useLanguage } from "../i18n";
import { useDocumentHead } from "../utils/seo";
import { getDirectionsUrl } from "../utils/navigation";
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

const isPhoneLayout = () => window.matchMedia?.("(max-width: 768px)").matches ?? false;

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
  const language = useLanguage();
  useDocumentHead({
    title: t("map"),
    description: t("mapSummary"),
    path: "/map",
    type: "website",
  });
  const [searchParams, setSearchParams] = useSearchParams();
  const navigate = useNavigate();
  const [files, setFiles] = useState<File[]>([]);
  const [draft, setDraft] = useState<MenuDraft>();
  const [menuRestaurantId, setMenuRestaurantId] = useState<string>();
  const [error, setError] = useState("");
  const uploadSectionRef = useRef<HTMLElement>(null);
  const [restaurantQuery, setRestaurantQuery] = useState("");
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
    return filterParam ? filterParam.split(",").filter(Boolean) : [];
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
  const [websiteUrlInput, setWebsiteUrlInput] = useState("");
  const [submittingUrl, setSubmittingUrl] = useState(false);
  const [fileLimitWarning, setFileLimitWarning] = useState(false);
  const [isAddRestaurantOpen, setIsAddRestaurantOpen] = useState(false);

  const draftId = draft?.id;
  const editToken = draft?.editToken;
  const draftStatus = draft?.status;
  const [sheetSnapPoint, setSheetSnapPoint] = useState<SnapPoint>(() =>
    searchParams.get("place") ? "expanded" : "collapsed",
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
      setSheetSnapPoint("expanded");
      if (restaurant.websiteUrl) {
        setWebsiteUrlInput(restaurant.websiteUrl);
      }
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

  const resetMenuState = () => {
    setDraft(undefined);
    setFiles([]);
    setLoadedFromCache(false);
  };

  const openDraft = (next: MenuDraft, restaurantId?: string) => {
    setDraft(next);
    setMenuRestaurantId(restaurantId);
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
      // 1. Check curated verified menu first (instant 0ms, offline-first & reliable)
      const curated = findCuratedMenu(restaurant.id, restaurant.name);
      if (curated && curated.sections && curated.sections.length > 0) {
        setLoadedFromCache(true);
        openDraft(curated, restaurant.id);
        // The one in the app does not have people's corrections.
        void getRestaurantMenu(restaurant.id, () => {
          // Someone has said that the place is no longer vegan, and this menu says that every dish is.
          setDraft((open) => (open === curated ? undefined : open));
        }).then((current) => {
          if (current) setDraft((open) => (open === curated ? current : open));
        });
        return;
      }

      // 2. Check cached menu from API
      const menu = await getRestaurantMenu(restaurant.id);
      if (menu && menu.sections && menu.sections.length > 0) {
        setLoadedFromCache(true);
        openDraft(menu, restaurant.id);
        return;
      }

      // 3. Try online discovery via official website
      const resolved = await resolveRestaurant(restaurant);
      if (resolved.websiteUrl) {
        setWebsiteUrlInput(resolved.websiteUrl);
        const cachedOrDiscovered = await discoverRestaurantMenu(resolved, resolved.websiteUrl);
        if (cachedOrDiscovered) {
          if (cachedOrDiscovered.status === "ready" && (cachedOrDiscovered.sections?.length ?? 0) > 0) {
            setLoadedFromCache(true);
            openDraft(cachedOrDiscovered, restaurant.id);
            return;
          }
          if (cachedOrDiscovered.status === "processing") {
            setLoadedFromCache(false);
            openDraft(cachedOrDiscovered, restaurant.id);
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
      setSheetSnapPoint((snap) => (snap === "expanded" ? (hasResults ? "half" : "collapsed") : snap));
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
      setSheetSnapPoint("expanded");
      if (autoScan) {
        void selectRestaurant(match);
      }
    } else {
      // If not yet loaded in local pins, fetch candidate directly from API
      void getRestaurantById(cleanId).then((candidate) => {
        if (candidate) {
          setSelectedRestaurant(candidate);
          setSheetSnapPoint("expanded");
          if (autoScan) {
            void selectRestaurant(candidate);
          }
        }
      });
    }
  }, [searchParams, restaurantResults, curatedPins, selectedRestaurant, setSearchParams]);

  useEffect(() => {
    const qParam = searchParams.get("q");
    if (qParam && !restaurantQuery) {
      setRestaurantQuery(qParam);
    }
  }, [searchParams]);

  // Debounced unified real-time search
  useEffect(() => {
    const query = restaurantQuery.trim();
    if (query.length < 2 || selectedRestaurant || searchSubmitted) {
      return;
    }
    const controller = new AbortController();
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

  const executeSearch = async (forcedQuery?: string) => {
    const query = (forcedQuery ?? restaurantQuery).trim();
    if (query.length < 2) return;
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
      setSearchingRestaurants(false);
    }
  };

  const handleSearchArea = async (
    center: { lat: number; lng: number },
    radius: number,
    bbox?: [number, number, number, number],
  ) => {
    setSearchingRestaurants(true);
    setSearchSubmitted(true);
    try {
      const results = await searchRestaurants("restaurant", {
        latitude: center.lat,
        longitude: center.lng,
        radius,
        bbox,
      });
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
      setSearchingRestaurants(false);
    }
  };

  const handleAddFiles = (incoming: File[]) => {
    const total = files.length + incoming.length;
    if (total > 8) {
      setFileLimitWarning(true);
      const allowed = incoming.slice(0, Math.max(0, 8 - files.length));
      setFiles((prev) => [...prev, ...allowed]);
    } else {
      setFileLimitWarning(false);
      setFiles((prev) => [...prev, ...incoming]);
    }
  };

  useEffect(() => {
    if (!draftId || !editToken || !draftStatus || draftStatus !== "processing") return;
    let pollCount = 0;
    const maxPolls = 45; // Max 90 seconds before transitioning to manual upload fallback

    const interval = window.setInterval(async () => {
      pollCount++;
      if (pollCount > maxPolls) {
        window.clearInterval(interval);
        setDraft((prev) =>
          prev
            ? {
                ...prev,
                status: "failed",
                error: tx(
                  "Website analysis took too long. You can upload the menu directly as a photo or PDF.",
                ),
              }
            : undefined,
        );
        return;
      }

      try {
        const next = await getMenuDraft(draftId, editToken);
        setDraft(next);
        if (next.status !== "processing") {
          window.clearInterval(interval);
        }
      } catch {
        if (pollCount > 3) {
          window.clearInterval(interval);
          setDraft((prev) =>
            prev
              ? {
                  ...prev,
                  status: "failed",
                  error: tx(
                    "Could not obtain official menu automatically. You can upload photos or PDF directly.",
                  ),
                }
              : undefined,
          );
        }
      }
    }, 2_000);
    return () => window.clearInterval(interval);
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

  if (draft && draft.status === "processing") {
    return (
      <div className="page menu-view-page menu-loading-view" style={{ minHeight: "80vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "2rem 1rem", textAlign: "center" }}>
        <button
          type="button"
          className="back-to-search-btn"
          style={{ position: "absolute", top: "1.5rem", left: "1.5rem" }}
          onClick={closeMenu}
        >
          <ArrowLeft size={16} />
          <span>{tx("Back to map")}</span>
        </button>
        <div style={{ maxWidth: "480px", width: "100%", background: "white", padding: "2.5rem 2rem", borderRadius: "18px", boxShadow: "0 10px 30px rgba(0,0,0,0.08)", border: "1px solid var(--line, #e2e8f0)" }}>
          <LoaderCircle className="spin" size={48} style={{ color: "var(--green, #047857)", margin: "0 auto 1.5rem" }} />
          <h2 style={{ fontSize: "1.5rem", fontWeight: 700, margin: "0 0 0.5rem" }}>{draft.restaurantName || selectedRestaurant?.name || tx("Discovering menu...")}</h2>
          <p style={{ color: "var(--muted, #64748b)", fontSize: "0.95rem", lineHeight: 1.5, margin: "0 0 1.5rem" }}>
            {tx("Reading official menu and analyzing dishes with artificial intelligence...")}
          </p>
          <div style={{ width: "100%", height: "6px", background: "#e2e8f0", borderRadius: "999px", overflow: "hidden", marginBottom: "1.5rem" }}>
            <div style={{ width: "60%", height: "100%", background: "var(--green, #047857)", borderRadius: "999px", animation: "pulse 1.5s infinite" }} />
          </div>
          <button
            type="button"
            className="secondary-button"
            style={{ fontSize: "0.88rem", padding: "0.6rem 1.25rem", margin: "0 auto", display: "inline-flex", alignItems: "center", gap: "0.5rem" }}
            onClick={() => {
              const currentRestaurant = selectedRestaurant;
              resetMenuState();
              menuEntryPushedRef.current = false;
              menuClosingRef.current = true;
              if (currentRestaurant) {
                handleSelectRestaurant(currentRestaurant, { closingMenu: true });
              } else {
                closeMenu();
              }
              window.setTimeout(() => {
                showUploadRef.current();
              }, 100);
            }}
          >
            <Upload size={15} />
            <span>{tx("Cancel and upload menu manually")}</span>
          </button>
        </div>
      </div>
    );
  }

  if (draft && draft.status === "failed") {
    return (
      <div className="page menu-view-page menu-failed-view" style={{ minHeight: "80vh", display: "flex", flexDirection: "column", alignItems: "center", justifyContent: "center", padding: "2rem 1rem", textAlign: "center" }}>
        <button
          type="button"
          className="back-to-search-btn"
          style={{ position: "absolute", top: "1.5rem", left: "1.5rem" }}
          onClick={closeMenu}
        >
          <ArrowLeft size={16} />
          <span>{tx("Back to map")}</span>
        </button>
        <div style={{ maxWidth: "500px", width: "100%", background: "white", padding: "2.5rem 2rem", borderRadius: "18px", boxShadow: "0 10px 30px rgba(0,0,0,0.08)", border: "1px solid var(--line, #e2e8f0)" }}>
          <div style={{ width: "52px", height: "52px", borderRadius: "50%", background: "#fef2f2", color: "#dc2626", display: "flex", alignItems: "center", justifyContent: "center", margin: "0 auto 1.25rem" }}>
            <AlertCircle size={28} />
          </div>
          <h2 style={{ fontSize: "1.35rem", fontWeight: 700, margin: "0 0 0.5rem" }}>
            {draft.restaurantName || selectedRestaurant?.name || tx("Menu not available automatically")}
          </h2>
          <p style={{ color: "var(--muted, #64748b)", fontSize: "0.92rem", lineHeight: 1.5, margin: "0 0 1.5rem" }}>
            {draft.error
              ? tx(draft.error)
              : tx("No readable menu page or PDF was found on the restaurant website. Upload the menu instead.")}
          </p>

          <div style={{ border: "2px dashed var(--line, #cbd5e1)", borderRadius: "14px", padding: "1.5rem 1rem", background: "var(--bg-subtle)", marginBottom: "1.25rem" }}>
            <label style={{ display: "flex", flexDirection: "column", alignItems: "center", gap: "0.6rem", cursor: "pointer" }}>
              <div style={{ display: "flex", gap: "0.5rem", color: "var(--green, #047857)" }}>
                <Camera size={24} />
                <FileText size={24} />
              </div>
              <span style={{ fontWeight: 600, fontSize: "0.92rem" }}>{tx("Choose menu photos or a PDF")}</span>
              <span style={{ fontSize: "0.78rem", color: "var(--muted, #64748b)" }}>{tx("JPG, PNG or PDF (max. 8 pages)")}</span>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                multiple
                style={{ display: "none" }}
                onChange={(event) => {
                  const chosen = [...(event.target.files ?? [])];
                  handleAddFiles(chosen);
                  event.target.value = "";
                }}
              />
            </label>
          </div>

          {/* Direct website or menu URL input fallback */}
          <div style={{ marginBottom: "1.25rem", textAlign: "left" }}>
            <label
              style={{
                display: "block",
                fontSize: "0.85rem",
                fontWeight: 600,
                marginBottom: "0.35rem",
                color: "var(--text)",
              }}
            >
              {tx("Or enter website or direct link to menu (PDF/web):")}
            </label>
            <form
              onSubmit={async (e) => {
                e.preventDefault();
                const raw = websiteUrlInput.trim();
                if (!raw) return;
                const url = !/^https?:\/\//i.test(raw) ? `https://${raw}` : raw;
                setSubmittingUrl(true);
                setError("");
                try {
                  const res = await discoverMenuByUrl(url, selectedRestaurant?.name);
                  if (res && (res.status === "processing" || (res.sections && res.sections.length > 0))) {
                    setLoadedFromCache(res.status === "ready");
                    setDraft(res);
                  } else {
                    setError(
                      res?.error
                        ? tx(res.error)
                        : tx(
                            "The website menu was found, but no dishes could be extracted. Upload the PDF or menu photos instead.",
                          ),
                    );
                  }
                } catch (urlErr) {
                  setError(
                    urlErr instanceof Error
                      ? urlErr.message
                      : tx("The restaurant website did not return an HTML page or PDF menu."),
                  );
                } finally {
                  setSubmittingUrl(false);
                }
              }}
              style={{ display: "flex", gap: "0.5rem" }}
            >
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={websiteUrlInput}
                onChange={(e) => setWebsiteUrlInput(e.target.value)}
                placeholder="restaurant.com / https://..."
                required
                style={{
                  flex: 1,
                  padding: "0.55rem 0.75rem",
                  borderRadius: "8px",
                  border: "1px solid var(--line, #cbd5e1)",
                  background: "var(--bg-subtle, #f8fafc)",
                  fontSize: "0.88rem",
                }}
              />
              <button
                type="submit"
                className="primary-button"
                disabled={submittingUrl || !websiteUrlInput.trim()}
                style={{ padding: "0.55rem 0.9rem", fontSize: "0.88rem", whiteSpace: "nowrap" }}
              >
                {submittingUrl ? (
                  <LoaderCircle className="spin" size={15} />
                ) : (
                  <Search size={15} />
                )}
                <span>{tx("Find menu")}</span>
              </button>
            </form>
          </div>

          {files.length > 0 && (
            <div style={{ marginBottom: "1.25rem", textAlign: "left" }}>
              <div style={{ fontWeight: 600, fontSize: "0.85rem", marginBottom: "0.5rem", color: "var(--text)" }}>
                {files.length} {files.length === 1 ? (language === "ca" ? "pàgina a punt" : "page ready") : (language === "ca" ? "pàgines a punt" : "pages ready")}
              </div>
              <button
                type="button"
                className="primary-button"
                style={{ width: "100%", justifyContent: "center" }}
                onClick={async () => {
                  setError("");
                  try {
                    setDraft(await createRestaurantMenuAnalysis(files, selectedRestaurant));
                  } catch (analysisError) {
                    setError(analysisError instanceof Error ? analysisError.message : tx("Analysis failed."));
                  }
                }}
              >
                <Upload size={16} />
                <span>{t("analyze")}</span>
              </button>
            </div>
          )}

          <div style={{ display: "flex", gap: "0.75rem", justifyContent: "center" }}>
            <button
              type="button"
              className="secondary-button"
              onClick={closeMenu}
            >
              <ArrowLeft size={16} />
              <span>{tx("Back to map")}</span>
            </button>
          </div>
        </div>
      </div>
    );
  }


  if (draft && draft.sections && draft.sections.length > 0) {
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
          restaurantId={menuRestaurantId}
          onUpdateMenu={(updated) => setDraft(updated)}
          cached={loadedFromCache}
          onEditSources={() => {
            closeMenu();
            window.setTimeout(() => {
              showUploadRef.current();
            }, 100);
          }}
        />
      </div>
    );
  }

  const handleUrlSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const urlToFetch = websiteUrlInput.trim();
    if (!urlToFetch) return;

    setError("");
    setSubmittingUrl(true);
    try {
      const discoveredDraft = await discoverMenuByUrl(urlToFetch, selectedRestaurant?.name);
      if (
        discoveredDraft &&
        (discoveredDraft.status === "processing" ||
          (discoveredDraft.sections && discoveredDraft.sections.length > 0))
      ) {
        setLoadedFromCache(discoveredDraft.status === "ready");
        openDraft(discoveredDraft);
      } else {
        setError(
          discoveredDraft?.error
            ? tx(discoveredDraft.error)
            : tx(
                "The website menu was found, but no dishes could be extracted. Upload the PDF or menu photos instead.",
              ),
        );
      }
    } catch (err) {
      setError(
        err instanceof Error
          ? err.message
          : tx("The restaurant website did not return an HTML page or PDF menu."),
      );
    } finally {
      setSubmittingUrl(false);
    }
  };

  const filteredResults = filterRestaurants(
    restaurantResults.filter((r) => !isPermanentlyClosedVenue(r)),
    activeFilters,
  );
  // Before a search the map shows featured places only; the rest of the catalogue appears by searching.
  const filteredCurated = filterRestaurants(
    curatedPins.filter((r) => r.isFeatured && !isPermanentlyClosedVenue(r)),
    activeFilters,
  );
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

  return (
    <div className="page fullscreen-map-page">
      <div className="map-view-hero">
        <BottomSheet
          snapPoint={sheetSnapPoint}
          onSnapChange={setSheetSnapPoint}
          isCompact={!selectedRestaurant && filteredResults.length === 0 && !restaurantQuery.trim() && !searchSubmitted}
          allowDrag={Boolean(selectedRestaurant || filteredResults.length > 0 || searchingRestaurants || searchSubmitted || restaurantQuery.trim().length >= 2)}
          className={selectedRestaurant && filteredResults.length > 0 ? "has-split-pane" : ""}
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

              <FilterPills
                activeFilters={activeFilters}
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
            const resultsListSource = filteredResults;
            if (!selectedRestaurant && resultsListSource.length === 0) {
              if (restaurantQuery.trim().length >= 2 || searchSubmitted) {
                return (
                  <div className="sidebar-empty-state" style={{ padding: "1.75rem 1rem", textAlign: "center" }}>
                    <div style={{ fontSize: "2rem", marginBottom: "0.5rem" }}>🍽️</div>
                    <p style={{ fontWeight: 600, margin: "0 0 0.35rem", fontSize: "1rem", color: "var(--text)" }}>
                      {tx("No matching restaurant was found. Try adding a city or area.")}
                    </p>
                    <p style={{ color: "var(--muted)", fontSize: "0.88rem", margin: "0 0 1.25rem" }}>
                      {tx("Can't find your restaurant? Add it")}
                    </p>
                    <button
                      type="button"
                      className="primary-button"
                      onClick={() => setIsAddRestaurantOpen(true)}
                      style={{ margin: "0 auto", fontSize: "0.92rem", padding: "0.6rem 1.2rem", display: "inline-flex", alignItems: "center", gap: "0.5rem" }}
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
                {resultsListSource.length > 0 ? (
                  <ul className="restaurant-results">
                    {resultsListSource.map((restaurant) => {
                      const directionsUrl = getDirectionsUrl(restaurant);
                      const distanceStr = formatDistance(
                        userCoords || (approximateLocation ? { lat: approximateLocation.latitude, lng: approximateLocation.longitude } : undefined),
                        { lat: restaurant.latitude, lng: restaurant.longitude },
                      );

                      const isCity = restaurant.placeType === "city";
                      const dietBadge = isCity ? undefined : getDietBadge(restaurant);

                      return (
                        <li
                          key={restaurant.id}
                          className={selectedRestaurant && sameRestaurant(restaurant, selectedRestaurant) ? "active clickable" : "clickable"}
                          onClick={() => handleSelectRestaurant(restaurant)}
                          onMouseEnter={() => setHoveredRestaurantId(restaurant.id)}
                          onMouseLeave={() => setHoveredRestaurantId(undefined)}
                        >
                          {isCity ? (
                            <div className="city-navigation-item" style={{ display: "flex", alignItems: "center", gap: "0.6rem" }}>
                              <MapPin size={20} className="city-item-icon" style={{ color: "var(--green)", flexShrink: 0 }} aria-hidden="true" />
                              <div>
                                <strong>{restaurant.name}</strong>
                                <span style={{ fontSize: "0.78rem", color: "var(--muted)", display: "block" }}>{restaurant.address && restaurant.address !== restaurant.name ? restaurant.address.replace(`${restaurant.name}, `, "") : tx("Explore area")}</span>
                              </div>
                            </div>
                          ) : (
                            <div>
                              <div style={{ display: "flex", alignItems: "center", gap: "0.4rem" }}>
                                <span aria-hidden="true" style={{ fontSize: "1.05rem" }}>{getCuisineIcon(restaurant)}</span>
                                <strong>{restaurant.name}</strong>
                              </div>
                              {dietBadge && (
                                <span className={`vegan-status-badge result-diet-badge ${dietBadge.className}`}>
                                  <span aria-hidden="true">{dietBadge.icon}</span>
                                  <span>{dietBadge.label}</span>
                                </span>
                              )}
                              <span>{[distanceStr, shortAddress(restaurant.address)].filter(Boolean).join(" · ")}</span>
                              <div className="restaurant-links">
                                <button
                                  type="button"
                                  className="restaurant-link-btn"
                                  disabled={searchingRestaurants || openingMenuRestaurantId === restaurant.id}
                                  onClick={(e) => {
                                    e.stopPropagation();
                                    void selectRestaurant(restaurant);
                                  }}
                                >
                                  {openingMenuRestaurantId === restaurant.id ? (
                                    <LoaderCircle className="spin" size={14} aria-hidden="true" />
                                  ) : (
                                    <Utensils aria-hidden="true" />
                                  )}
                                  <span>{tx("Menu")}</span>
                                </button>
                                {restaurant.websiteUrl && (
                                  <a
                                    href={restaurant.websiteUrl}
                                    target="_blank"
                                    rel="noreferrer"
                                    onClick={(e) => e.stopPropagation()}
                                  >
                                    <Globe aria-hidden="true" />
                                    <span>
                                      {/instagram\.com/i.test(restaurant.websiteUrl)
                                        ? tx("Instagram")
                                        : /facebook\.com/i.test(restaurant.websiteUrl)
                                          ? tx("Facebook")
                                          : tx("Website")}
                                    </span>
                                  </a>
                                )}
                                <a
                                  href={directionsUrl}
                                  target="_blank"
                                  rel="noreferrer"
                                  onClick={(e) => e.stopPropagation()}
                                >
                                  <Navigation aria-hidden="true" />
                                  <span>{tx("Directions")}</span>
                                </a>
                              </div>
                            </div>
                          )}
                        </li>
                      );
                    })}
                    <li
                      className="clickable add-restaurant-prompt-item"
                      onClick={() => setIsAddRestaurantOpen(true)}
                      style={{
                        borderTop: "1px dashed var(--line, #cbd5e1)",
                        marginTop: "0.75rem",
                        padding: "0.85rem 0.5rem",
                        textAlign: "center",
                        color: "var(--green, #047857)",
                        fontWeight: 600,
                        fontSize: "0.88rem",
                        display: "flex",
                        alignItems: "center",
                        justifyContent: "center",
                        gap: "0.45rem",
                        background: "transparent",
                      }}
                    >
                      <PlusCircle size={16} aria-hidden="true" />
                      <span>{tx("Don't see what you're looking for? Add restaurant manually")}</span>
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
                      onUploadMenu={(r) => {
                        if (r.websiteUrl) setWebsiteUrlInput(r.websiteUrl);
                        showUpload();
                      }}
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
                  onUploadMenu={(r) => {
                    if (r.websiteUrl) setWebsiteUrlInput(r.websiteUrl);
                    showUpload();
                  }}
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

      {/* Upload menu section below the map */}
      <section
        className={`menu-upload bottom-menu-upload ${uploadOpen ? "open" : ""}`}
        ref={uploadSectionRef}
        tabIndex={-1}
        aria-label={tx("Add the menu")}
        onKeyDown={(event) => {
          if (event.key === "Escape" && uploadOpen) closeUpload();
        }}
      >
        <button type="button" className="menu-upload-close" onClick={closeUpload} aria-label={tx("Close")}>
          <X size={22} aria-hidden="true" />
        </button>
        <div className="menu-upload-heading">
          <h2>{tx("Add the menu")}</h2>
          <p>{tx("Upload a menu (photos or PDF) to analyze its dishes.")}</p>
          {selectedRestaurant && <p><strong>{selectedRestaurant.name}</strong></p>}
        </div>

        {/* 1. Direct Website or Menu Link input */}
        <div className="menu-url-section-card" style={{ marginBottom: "1.25rem" }}>
          <div className="menu-url-header">
            <Globe aria-hidden="true" />
            <h3>{tx("Website or menu link")}</h3>
          </div>
          <p style={{ fontSize: "0.85rem", color: "var(--muted)", margin: "0.2rem 0 0.75rem" }}>
            {tx("Enter the restaurant's website or direct link to their menu (PDF or web):")}
          </p>
          <form onSubmit={(e) => void handleUrlSubmit(e)} className="menu-url-form">
            <input
              type="url"
              value={websiteUrlInput}
              onChange={(e) => setWebsiteUrlInput(e.target.value)}
              placeholder={selectedRestaurant?.websiteUrl || "https://..."}
              aria-label={tx("Website or menu link")}
              required
            />
            <button
              type="submit"
              className="primary-button submit-url-btn"
              disabled={submittingUrl || !websiteUrlInput.trim()}
              aria-label={tx("Find menu")}
            >
              {submittingUrl ? <LoaderCircle className="spin" /> : <Search size={18} aria-hidden="true" />}
              <span>{tx("Find menu")}</span>
            </button>
          </form>
        </div>

        <div style={{ textAlign: "center", margin: "1rem 0", color: "var(--muted)", fontSize: "0.85rem", fontWeight: 500 }}>
          <span>— {tx("or upload photos / PDF")} —</span>
        </div>

        {/* 2. Camera and File Options */}
        <div className="upload-options">
          <label className="upload-option camera-option">
            <Camera aria-hidden="true" />
            <span>
              <strong>{tx("Take photos")}</strong>
              <small>{tx("Take one per page")}</small>
            </span>
            <input
              type="file"
              accept="image/*"
              capture="environment"
              onChange={(event) => {
                const captured = [...(event.target.files ?? [])];
                handleAddFiles(captured);
                event.target.value = "";
              }}
            />
          </label>
          <label className="upload-option">
            <Images aria-hidden="true" />
            <span>
              <strong>{tx("Choose files")}</strong>
              <small>{tx("Photos or a PDF")}</small>
            </span>
            <input
              type="file"
              accept="application/pdf,image/jpeg,image/png,image/webp"
              multiple
              onChange={(event) => {
                const chosen = [...(event.target.files ?? [])];
                handleAddFiles(chosen);
                event.target.value = "";
              }}
            />
          </label>
        </div>

        {/* File limit alert if user attempts more than 8 */}
        {fileLimitWarning && (
          <div className="file-limit-warning" role="alert">
            <AlertCircle aria-hidden="true" />
            <span>{tx("Maximum limit of 8 files reached.")}</span>
          </div>
        )}

        {files.length > 0 && (
          <>
            <div className="file-list-heading">
              <span>
                {files.length}{" "}
                {language === "ca"
                  ? `${files.length === 1 ? "pàgina" : "pàgines"} a punt`
                  : `${files.length === 1 ? "page" : "pages"} ready`}
              </span>
              <small>{tx("Photos are read in this order.")}</small>
            </div>
            <ul className="file-list">
              {files.map((file, index) => (
                <li key={`${file.name}-${file.lastModified}-${index}`}>
                  <span className="file-number">{index + 1}</span>
                  {file.type === "application/pdf" ? <FileText /> : <FileImage />}
                  <span>{file.name}</span>
                  <button
                    type="button"
                    aria-label={`Remove ${file.name}`}
                    onClick={() => setFiles(files.filter((_, candidate) => candidate !== index))}
                  >
                    <X />
                  </button>
                </li>
              ))}
            </ul>
          </>
        )}

        {files.length > 0 && (
          <button
            type="button"
            className="primary-button large-button"
            disabled={draft?.status === "processing"}
            onClick={async () => {
              setError("");
              try {
                setLoadedFromCache(false);
                openDraft(await createRestaurantMenuAnalysis(files, selectedRestaurant), selectedRestaurant?.id);
              } catch (analysisError) {
                setError(analysisError instanceof Error ? analysisError.message : tx("Analysis failed."));
              }
            }}
          >
            {draft?.status === "processing" ? <LoaderCircle className="spin" /> : <Upload />}
            {draft?.status === "processing" ? tx("Extracting dishes…") : t("analyze")}
          </button>
        )}
        {(error || draft?.error) && <div className="error-banner" role="alert">{error || draft?.error}</div>}
      </section>

      <AddRestaurantModal
        isOpen={isAddRestaurantOpen}
        onClose={() => setIsAddRestaurantOpen(false)}
        initialName={restaurantQuery.trim()}
        onRestaurantCreated={(newRestaurant) => {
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
    </div>
  );
}
