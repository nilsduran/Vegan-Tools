/**
 * @file RestaurantMenuPage.tsx
 * @description Dedicated standalone view for exploring a restaurant's complete menu (/restaurant/:id/menu).
 * Provides full dietary filtering (vegan, vegetarian, adaptable dishes), price details,
 * ingredient rationale, and allergen indicators based on the user's dietary preferences.
 */

import { useState, useEffect } from "react";
import { useParams, Link } from "react-router-dom";
import {
  ArrowLeft,
  ExternalLink,
  LoaderCircle,
  MapPin,
} from "lucide-react";
import {
  findCuratedMenu,
  type MenuDraft,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import {
  createRestaurantMenuAnalysis,
  discoverMenuByUrl,
  discoverRestaurantMenu,
  getRestaurantById,
  getRestaurantMenu,
  refreshRestaurantMenu,
  type MenuRefresh,
  resolveRestaurant,
} from "../api";
import { MenuUpload } from "../components/MenuUpload";
import { MenuView } from "../components/MenuView";
import { followMenuDraft } from "../menu-polling";
import { tx, useLanguage } from "../i18n";
import { getCachedRestaurant, saveCachedRestaurant } from "../utils/restaurantCache";
import "./RestaurantMenuPage.css";

function isSocialMediaUrl(url?: string): boolean {
  if (!url) return false;
  try {
    const parsed = new URL(url);
    const hostname = parsed.hostname.toLowerCase().replace(/^www\./, "");
    const blocked = [
      "facebook.com",
      "instagram.com",
      "tiktok.com",
      "twitter.com",
      "x.com",
      "tripadvisor.com",
      "yelp.com",
      "thefork.com",
      "glovoapp.com",
      "ubereats.com",
    ];
    return blocked.some((b) => hostname === b || hostname.endsWith(`.${b}`));
  } catch {
    return false;
  }
}

export function RestaurantMenuPage() {
  const { id = "" } = useParams();
  useLanguage(); // Draws the page again when it changes.

  const [restaurant, setRestaurant] = useState<RestaurantCandidate | null>(() => {
    return id ? getCachedRestaurant(id) ?? null : null;
  });
  const [loadingRestaurant, setLoadingRestaurant] = useState(!restaurant);

  const [menuDraft, setMenuDraft] = useState<MenuDraft | null>(() => {
    return id ? findCuratedMenu(id) ?? null : null;
  });
  const [loadingMenu, setLoadingMenu] = useState(!menuDraft);
  const [menuError, setMenuError] = useState<string | null>(null);

  /** The dishes found so far, while the rest of the menu is read. */
  const showDishes = (menu: MenuDraft) => {
    if (menu.sections.length > 0) setMenuDraft(menu);
  };

  const [menuFiles, setMenuFiles] = useState<File[]>([]);

  // 1. Fetch restaurant candidate if not in memory
  useEffect(() => {
    if (!id) return;
    if (!restaurant) {
      setLoadingRestaurant(true);
      void getRestaurantById(id)
        .then((cand) => {
          if (cand) {
            setRestaurant(cand);
            saveCachedRestaurant(cand);
          }
        })
        .finally(() => setLoadingRestaurant(false));
    }
  }, [id, restaurant]);

  // 2. Load menu (curated, API, or automated discovery via website)
  useEffect(() => {
    if (!id) return;

    let isCancelled = false;

    async function loadMenuFlow() {
      // 1. Check curated menu first (instant 0ms, offline-first)
      const curated = findCuratedMenu(id);
      if (curated) {
        if (!isCancelled) {
          setMenuDraft(curated);
          setLoadingMenu(false);
        }
        // The one in the app does not have people's corrections.
        let withdrawn = false;
        const current = await getRestaurantMenu(id, () => {
          withdrawn = true;
        });
        if (isCancelled) return;
        if (current) setMenuDraft((open) => (open === curated ? current : open));
        if (!withdrawn) return;
        // Someone has said that the place is no longer vegan, and this menu says that every dish is.
        setMenuDraft(null);
      }

      setLoadingMenu(true);
      setMenuError(null);

      // 2. Check backend API for menu
      try {
        const savedDraft = await getRestaurantMenu(id);
        if (isCancelled) return;
        if (savedDraft && savedDraft.sections && savedDraft.sections.length > 0) {
          setMenuDraft(savedDraft);
          setLoadingMenu(false);
          return;
        }
      } catch {
        // Proceed to auto-discovery
      }

      // 3. Ensure we have candidate data
      let candidate = restaurant;
      if (!candidate) {
        try {
          candidate = await getRestaurantById(id);
          if (candidate && !isCancelled) {
            setRestaurant(candidate);
            saveCachedRestaurant(candidate);
          }
        } catch {
          // Fall through
        }
      }

      if (isCancelled) return;

      if (!candidate) {
        setLoadingMenu(false);
        return;
      }

      // 4. Resolve website URL if missing or if it's currently a social link
      let candidateWithWebsite = candidate;
      if (!candidateWithWebsite.websiteUrl || isSocialMediaUrl(candidateWithWebsite.websiteUrl)) {
        try {
          const resolved = await resolveRestaurant(candidate);
          if (!isCancelled && resolved) {
            candidateWithWebsite = resolved;
            setRestaurant(resolved);
            saveCachedRestaurant(resolved);
          }
        } catch {
          // Resolution failed, will fall through to manual prompt
        }
      }

      if (isCancelled) return;

      // 5. Run auto-discovery if website is known and not purely a social media wall
      if (candidateWithWebsite.websiteUrl && !isSocialMediaUrl(candidateWithWebsite.websiteUrl)) {
        try {
          const discDraft = await discoverRestaurantMenu(
            candidateWithWebsite,
            candidateWithWebsite.websiteUrl,
          );
          if (!isCancelled) {
            const finalDraft = await followMenuDraft(discDraft, () => isCancelled, showDishes);
            if (!isCancelled && finalDraft.sections && finalDraft.sections.length > 0) {
              setMenuDraft(finalDraft);
              setLoadingMenu(false);
              return;
            }
          }
        } catch {
          // Discovery failed
        }
      }

      if (!isCancelled) {
        setLoadingMenu(false);
      }
    }

    void loadMenuFlow();

    return () => {
      isCancelled = true;
    };
  }, [id]);

  /** Reads what the person has given, and shows it or says why not. */
  const showMenu = async (read: () => Promise<MenuDraft>, nothingFound: string) => {
    setMenuError(null);
    try {
      const menu = await followMenuDraft(await read(), () => false, showDishes);
      if (menu.sections.length > 0) setMenuDraft(menu);
      else setMenuError(tx(menu.error ?? nothingFound));
    } catch (error) {
      setMenuError(error instanceof Error ? tx(error.message) : tx(nothingFound));
    }
  };

  const [isRefreshingMenu, setIsRefreshingMenu] = useState(false);
  const [refreshNotice, setRefreshNotice] = useState<string>();
  /** A new reading that fails, or is cut short, does not replace the menu on screen. */
  const showNewReading = (read: MenuDraft) => {
    if (read.status === "failed" || read.sections.length === 0) {
      throw new Error(read.error ?? "Finding menu on website failed.");
    }
    setMenuDraft(read);
  };
  const handleRefreshFromSource = async () => {
    const url = menuDraft?.sourceUrl;
    if (!url) return;
    setIsRefreshingMenu(true);
    setRefreshNotice(undefined);
    try {
      let answer: MenuRefresh;
      try {
        answer = await refreshRestaurantMenu(id);
      } catch (error) {
        if ((error as { code?: string }).code !== "MENU_NOT_FOUND") throw error;
        // Nobody has saved this menu: it is only read again.
        showNewReading(await followMenuDraft(await discoverMenuByUrl(url, restaurant ?? { id, name: "" }), () => false));
        return;
      }
      if (answer.outcome === "recent") {
        setRefreshNotice(tx("This menu was already checked in the last day."));
      } else if (answer.outcome === "unchanged") {
        setRefreshNotice(tx("The website still has the same menu."));
        const current = await getRestaurantMenu(id, undefined, true);
        if (current) setMenuDraft(current);
      } else {
        const read = await followMenuDraft(answer.draft, () => false);
        showNewReading(read);
        const saved = await getRestaurantMenu(id, undefined, true);
        if (saved?.id === read.id) setMenuDraft(saved);
        setRefreshNotice(
          saved?.id === read.id
            ? tx("The menu has been updated.")
            : tx("This new reading is only for you: everyone else still sees the saved menu."),
        );
      }
    } catch (error) {
      setRefreshNotice(tx(error instanceof Error ? error.message : "Finding menu on website failed."));
    } finally {
      setIsRefreshingMenu(false);
    }
  };

  return (
    <div className="page menu-view-page menu-page">
      <nav className="menu-page-bar">
        <Link to={`/restaurant/${id}`} className="detail-back-link">
          <ArrowLeft size={18} aria-hidden="true" />
          <span>{tx("Place details")}</span>
        </Link>
        {restaurant && (
          <Link to={`/map?q=${encodeURIComponent(restaurant.name)}`} className="detail-back-link">
            <MapPin size={18} aria-hidden="true" />
            <span>{tx("View on map")}</span>
          </Link>
        )}
      </nav>
      <h1>{restaurant?.name || menuDraft?.restaurantName || tx("Menu")}</h1>

      {(loadingMenu || loadingRestaurant) && !menuDraft && (
        <p className="menu-page-loading" role="status">
          <LoaderCircle className="spin" size={32} aria-hidden="true" />
          <span>{tx("Loading menu...")}</span>
        </p>
      )}

      {/* Active interactive menu with full dietary filtering */}
      {menuDraft && menuDraft.sections && menuDraft.sections.length > 0 && (
        <MenuView
          showTitle={false}
          menu={menuDraft}
          restaurantId={id}
          onUpdateMenu={(updated) => setMenuDraft(updated)}
          onEditSources={menuDraft.status === "failed" ? () => setMenuDraft(null) : undefined}
          // The menu of a brand was read for another place: it is not this one's to read again.
          onRefreshFromSource={menuDraft.sourceUrl && !menuDraft.brandMenu ? () => void handleRefreshFromSource() : undefined}
          isRefreshing={isRefreshingMenu}
          refreshNotice={refreshNotice}
        />
      )}

      {!loadingMenu && !menuDraft?.sections?.length && (
        <div className="menu-missing">
          <MenuUpload
            title={tx("We do not have the menu yet")}
            files={menuFiles}
            onFilesChange={setMenuFiles}
            onReadFiles={(files) => showMenu(() => createRestaurantMenuAnalysis(files, restaurant ?? undefined), "Menu analysis could not extract dishes from the uploaded files.")}
            onReadLink={(url) => showMenu(() => discoverMenuByUrl(url, restaurant ?? { id, name: "" }), "Finding menu on website failed.")}
            error={menuError ?? undefined}
          />
          {restaurant?.websiteUrl && (
            <a href={restaurant.websiteUrl} target="_blank" rel="noreferrer" className="secondary-button">
              <ExternalLink size={18} aria-hidden="true" />
              <span>{/instagram\.com/i.test(restaurant.websiteUrl) ? tx("See their Instagram") : tx("Visit their website")}</span>
            </a>
          )}
        </div>
      )}
    </div>
  );
}
