/**
 * @file RestaurantMenuPage.tsx
 * @description Dedicated standalone view for exploring a restaurant's complete menu (/restaurant/:id/menu).
 * Provides full dietary filtering (vegan, vegetarian, adaptable dishes), price details,
 * ingredient rationale, and allergen indicators based on the user's dietary preferences.
 */

import { useState, useEffect, type FormEvent } from "react";
import { useParams, Link, useNavigate } from "react-router-dom";
import {
  ArrowLeft,
  BookOpen,
  Camera,
  Compass,
  FileText,
  Globe,
  LoaderCircle,
  MapPin,
  Search,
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
  resolveRestaurant,
} from "../api";
import { MenuView } from "../components/MenuView";
import { followMenuDraft } from "../menu-polling";
import { tx, useLanguage } from "../i18n";
import { getCachedRestaurant, saveCachedRestaurant } from "../utils/restaurantCache";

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
  const navigate = useNavigate();
  const language = useLanguage();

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

  // Manual URL & file fallback state
  const [customMenuUrl, setCustomMenuUrl] = useState("");
  const [isAnalyzingCustomUrl, setIsAnalyzingCustomUrl] = useState(false);
  const [isUploadingMenuFiles, setIsUploadingMenuFiles] = useState(false);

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
            if (cand.websiteUrl && !customMenuUrl) {
              setCustomMenuUrl(cand.websiteUrl);
            }
          }
        })
        .finally(() => setLoadingRestaurant(false));
    } else if (restaurant.websiteUrl && !customMenuUrl) {
      setCustomMenuUrl(restaurant.websiteUrl);
    }
  }, [id, restaurant, customMenuUrl]);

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
            if (candidate.websiteUrl && !customMenuUrl) {
              setCustomMenuUrl(candidate.websiteUrl);
            }
          }
        } catch {
          // Fall through
        }
      }

      if (isCancelled) return;

      if (!candidate) {
        setLoadingMenu(false);
        setMenuError(tx("Could not obtain official menu automatically."));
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
            if (resolved.websiteUrl && !isSocialMediaUrl(resolved.websiteUrl)) {
              setCustomMenuUrl(resolved.websiteUrl);
            }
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
        if (candidateWithWebsite.websiteUrl && isSocialMediaUrl(candidateWithWebsite.websiteUrl)) {
          setMenuError(tx("This restaurant only lists a social media profile. Enter their direct menu link or upload photos/PDF."));
        } else {
          setMenuError(tx("Could not obtain official menu automatically."));
        }
      }
    }

    void loadMenuFlow();

    return () => {
      isCancelled = true;
    };
  }, [id]);

  const handleCustomUrlSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const raw = customMenuUrl.trim();
    if (!raw) return;
    const url = !/^https?:\/\//i.test(raw) ? `https://${raw}` : raw;
    setIsAnalyzingCustomUrl(true);
    setMenuError(null);
    let cancelled = false;
    try {
      const res = await discoverMenuByUrl(url, restaurant ?? { id, name: "" });
      const finalDraft = await followMenuDraft(res, () => cancelled, showDishes);
      if (finalDraft.sections && finalDraft.sections.length > 0) {
        setMenuDraft(finalDraft);
      } else {
        setMenuError(
          finalDraft.error
            ? tx(finalDraft.error)
            : tx("Finding menu on website failed."),
        );
      }
    } catch (err) {
      setMenuError(err instanceof Error ? err.message : tx("Finding menu on website failed."));
    } finally {
      setIsAnalyzingCustomUrl(false);
    }
  };

  const [isRefreshingMenu, setIsRefreshingMenu] = useState(false);
  const handleRefreshFromSource = async () => {
    const url = menuDraft?.sourceUrl;
    if (!url) return;
    setIsRefreshingMenu(true);
    setMenuError(null);
    try {
      const res = await discoverMenuByUrl(url, restaurant ?? { id, name: "" });
      const finalDraft = await followMenuDraft(res, () => false);
      // A reading cut short does not replace the whole menu on screen.
      if (finalDraft.status !== "failed" && finalDraft.sections.length > 0) {
        setMenuDraft(finalDraft);
      } else {
        setMenuError(finalDraft.error ? tx(finalDraft.error) : tx("Finding menu on website failed."));
      }
    } catch (err) {
      setMenuError(err instanceof Error ? err.message : tx("Finding menu on website failed."));
    } finally {
      setIsRefreshingMenu(false);
    }
  };

  const handleCustomFileUpload = async (files: File[]) => {
    if (files.length === 0) return;
    setIsUploadingMenuFiles(true);
    setMenuError(null);
    let cancelled = false;
    try {
      const draft = await createRestaurantMenuAnalysis(files, restaurant ?? undefined);
      const finalDraft = await followMenuDraft(draft, () => cancelled, showDishes);
      if (finalDraft.sections && finalDraft.sections.length > 0) {
        setMenuDraft(finalDraft);
      } else {
        setMenuError(
          finalDraft.error
            ? tx(finalDraft.error)
            : tx("Menu analysis could not extract dishes from the uploaded files."),
        );
      }
    } catch (err) {
      setMenuError(err instanceof Error ? err.message : tx("Menu analysis failed"));
    } finally {
      setIsUploadingMenuFiles(false);
    }
  };

  return (
    <div className="page menu-view-page" style={{ maxWidth: "860px", margin: "0 auto", padding: "1.25rem 1rem" }}>
      {/* Top back navigation */}
      <nav style={{ display: "flex", alignItems: "center", justifyContent: "space-between", marginBottom: "1.25rem" }}>
        <Link
          to={`/restaurant/${id}`}
          className="detail-back-link"
        >
          <ArrowLeft size={16} aria-hidden="true" />
          <span>{restaurant?.name ? restaurant.name : tx("Back")}</span>
        </Link>
        {restaurant && (
          <Link
            to={`/map?q=${encodeURIComponent(restaurant.name)}`}
            className="detail-back-link"
            style={{ fontSize: "var(--fs-sm)" }}
          >
            <MapPin size={15} aria-hidden="true" />
            <span>{tx("View on map")}</span>
          </Link>
        )}
      </nav>

      {/* Restaurant Title Header */}
      <div style={{ marginBottom: "0.75rem" }}>
        <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
          <BookOpen size={22} style={{ color: "var(--green)" }} aria-hidden="true" />
          <h1 style={{ margin: 0, fontSize: "var(--fs-xl)", fontWeight: 700 }}>
            {restaurant?.name || menuDraft?.restaurantName || tx("Menu")}
          </h1>
        </div>
      </div>

      {/* Loading state */}
      {(loadingMenu || loadingRestaurant) && !menuDraft && (
        <div style={{ padding: "3rem 1rem", textAlign: "center" }}>
          <LoaderCircle className="spin" size={32} style={{ margin: "0 auto 1rem", color: "var(--green)" }} />
          <p style={{ color: "var(--text-muted)", fontSize: "var(--fs-sm)" }}>
            {tx("Loading menu...")}
          </p>
        </div>
      )}

      {/* Active interactive menu with full dietary filtering */}
      {menuDraft && menuDraft.sections && menuDraft.sections.length > 0 && (
        <MenuView
          showTitle={false}
          menu={menuDraft}
          restaurantId={id}
          onUpdateMenu={(updated) => setMenuDraft(updated)}
          onEditSources={menuDraft.status === "failed" ? () => setMenuDraft(null) : undefined}
          onRefreshFromSource={menuDraft.sourceUrl ? () => void handleRefreshFromSource() : undefined}
          isRefreshing={isRefreshingMenu}
        />
      )}

      {/* Fallback when no menu could be found */}
      {!loadingMenu && (!menuDraft || !menuDraft.sections || menuDraft.sections.length === 0) && (
        <div
          style={{
            background: "var(--bg-subtle)",
            border: "1px solid var(--line)",
            borderRadius: "var(--R)",
            padding: "1.75rem",
            maxWidth: "540px",
            margin: "1rem auto",
          }}
        >
          <h3 style={{ margin: "0 0 0.5rem 0", fontSize: "var(--fs-md)" }}>
            {tx("Menu not available yet")}
          </h3>
          <p style={{ color: "var(--text-muted)", fontSize: "var(--fs-sm)", lineHeight: 1.5, margin: 0 }}>
            {tx("Could not obtain official menu automatically. You can enter a direct link to the menu or upload photos/PDF.")}
          </p>

          {menuError && menuError !== tx("Could not obtain official menu automatically.") && (
            <div
              style={{
                marginTop: "0.85rem",
                padding: "0.6rem 0.85rem",
                borderRadius: "var(--r)",
                background: "var(--bg-subtle)",
                color: "var(--red)",
                fontSize: "var(--fs-sm)",
              }}
            >
              {menuError}
            </div>
          )}

          {/* Direct website/menu link */}
          <div style={{ marginTop: "1.2rem" }}>
            <label style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 600, marginBottom: "0.35rem" }}>
              {tx("Website or menu link")}
            </label>
            <form onSubmit={(e) => void handleCustomUrlSubmit(e)} style={{ display: "flex", gap: "0.5rem" }}>
              <input
                type="text"
                inputMode="url"
                autoCapitalize="none"
                autoCorrect="off"
                spellCheck={false}
                value={customMenuUrl}
                onChange={(e) => setCustomMenuUrl(e.target.value)}
                placeholder="restaurant.com / https://..."
                required
                style={{
                  flex: 1,
                  minWidth: 0,
                  padding: "0.55rem 0.75rem",
                  borderRadius: "var(--r)",
                  border: "1px solid var(--line)",
                  fontSize: "var(--fs-sm)",
                  background: "var(--bg-card)",
                }}
              />
              <button
                type="submit"
                className="primary-button"
                disabled={isAnalyzingCustomUrl || !customMenuUrl.trim()}
                style={{ padding: "0.55rem 0.9rem", fontSize: "var(--fs-sm)", whiteSpace: "nowrap" }}
              >
                {isAnalyzingCustomUrl ? <LoaderCircle className="spin" size={15} /> : <Search size={15} />}
                <span>{tx("Find menu")}</span>
              </button>
            </form>
          </div>

          {/* File upload */}
          <div style={{ marginTop: "1rem" }}>
            <label
              style={{
                display: "flex",
                flexDirection: "column",
                alignItems: "center",
                gap: "0.4rem",
                padding: "1rem",
                border: "2px dashed var(--line)",
                borderRadius: "var(--r)",
                background: "var(--bg-card)",
                cursor: isUploadingMenuFiles ? "wait" : "pointer",
                textAlign: "center",
              }}
            >
              <div style={{ display: "flex", gap: "0.4rem", color: "var(--green)" }}>
                <Camera size={18} />
                <FileText size={18} />
              </div>
              <span style={{ fontSize: "var(--fs-sm)", fontWeight: 600 }}>
                {isUploadingMenuFiles ? tx("Extracting dishes…") : tx("Upload menu photo or PDF")}
              </span>
              <span style={{ fontSize: "var(--fs-xs)", color: "var(--text-muted)" }}>
                {tx("JPG, PNG or PDF (max. 8 pages)")}
              </span>
              <input
                type="file"
                accept="application/pdf,image/jpeg,image/png,image/webp"
                multiple
                disabled={isUploadingMenuFiles}
                className="sr-only"
                onChange={(e) => {
                  const files = [...(e.target.files ?? [])];
                  if (files.length > 0) void handleCustomFileUpload(files);
                  e.target.value = "";
                }}
              />
            </label>
          </div>

          {restaurant?.websiteUrl && (
            <div style={{ marginTop: "1rem", textAlign: "center" }}>
              <a
                href={restaurant.websiteUrl}
                target="_blank"
                rel="noreferrer"
                className="secondary-button"
                style={{ width: "100%", justifyContent: "center" }}
              >
                <Globe size={15} />
                <span>
                  {/instagram\.com/i.test(restaurant.websiteUrl)
                    ? tx("Visit Instagram profile")
                    : isSocialMediaUrl(restaurant.websiteUrl)
                      ? tx("Visit social profile")
                      : tx("Visit restaurant website")}
                </span>
              </a>
            </div>
          )}
        </div>
      )}
    </div>
  );
}
