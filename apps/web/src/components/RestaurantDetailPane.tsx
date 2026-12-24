/**
 * @file RestaurantDetailPane.tsx
 * @description Detailed inspection pane for selected restaurant venues.
 * Displays opening hours, contact details, turn-by-turn navigation links, public transit estimates,
 * menu trigger actions, and community review threads.
 */

import { useEffect, useState } from "react";
import { Link } from "react-router-dom";
import type { RestaurantCandidate } from "@vegan-tools/domain";
import {
  Bookmark,
  Car,
  Check,
  Clock,
  Copy,
  ExternalLink,
  Footprints,
  FolderPlus,
  Globe,
  Heart,
  Info,
  LoaderCircle,
  MapPin,
  Navigation,
  Pencil,
  Share2,
  Upload,
  Utensils,
  X,
} from "lucide-react";
import { t, tx, useLanguage } from "../i18n";
import { useAnnouncement } from "../utils/announce";
import { formatOpeningHours } from "../utils/openingHours";
import { evaluateOpeningHours, shortAddress } from "@vegan-tools/domain";
import { getDirectionsUrl } from "../utils/navigation";
import { getTransitEstimate, type TransitEstimate } from "../utils/transit";
import { saveCachedRestaurant } from "../utils/restaurantCache";
import { RestaurantReviews } from "./RestaurantReviews";
import {
  isRestaurantInList,
  toggleRestaurantInList,
  loadUserLists,
  createCustomList,
  isLiked,
  isWantToGo,
  toggleLiked,
  toggleWantToGo,
  type UserRestaurantList,
} from "../utils/userLists";
import { ListSelectModal } from "./ListSelectModal";
import { EditRestaurantModal } from "./EditRestaurantModal";
import { AuthDialog } from "./AuthDialog";
import { useAuth } from "../auth";
import { DietTag } from "./DietTag";
import { Rating } from "./Rating";
import { getRestaurantDiet } from "../utils/diet";

// Extract cuisine tags from restaurant cuisine, tags, notes or name (each distinct category gets its own tag)
export function getCuisineTags(restaurant: RestaurantCandidate): Array<{ icon: string; label: string }> {
  const name = (restaurant.name || "").toLowerCase();
  const tags = (restaurant.tags ?? []).map((t) => t.toLowerCase());
  const cuisine = (restaurant.cuisine ?? "").toLowerCase();
  const notes = ("notes" in restaurant && typeof (restaurant as Record<string, unknown>).notes === "string"
    ? (restaurant as Record<string, unknown>).notes as string
    : "").toLowerCase();
  const text = `${name} ${tags.join(" ")} ${cuisine} ${notes}`;

  const result: Array<{ icon: string; label: string }> = [];
  const addedLabels = new Set<string>();

  const addTag = (icon: string, label: string) => {
    if (!addedLabels.has(label)) {
      addedLabels.add(label);
      result.push({ icon, label });
    }
  };

  // 1. Brunch (sandwich icon)
  if (name.includes("asante") || text.includes("brunch") || text.includes("breakfast") || text.includes("esmorzar")) {
    addTag("🥪", "Brunch");
  }

  // 2. Coffee & Café (coffee cup icon)
  if (text.includes("cafe") || text.includes("cafè") || text.includes("cafeter") || text.includes("coffee") || text.includes("matcha") || text.includes("chai") || text.includes("morgentau")) {
    addTag("☕", "Café");
  }

  // 3. Fleca / Bakery (bread icon)
  if (text.includes("bakery") || text.includes("fleca") || text.includes("forn") || text.includes("panader") || text.includes("boulangerie") || text.includes("bread") || text.includes(" pa ")) {
    addTag("🥖", "Fleca");
  }

  // 4. Pastisseria / Pastry (croissant icon)
  if (name.includes("besneta") || name.includes("hanai") || text.includes("pastiss") || text.includes("pasteler") || text.includes("croissant") || text.includes("cake") || text.includes("pastry") || text.includes("dolç") || text.includes("pastissos")) {
    addTag("🥐", "Pastisseria");
  }

  // 5. Gelateria / Ice cream
  if (text.includes("ice_cream") || text.includes("gelat") || text.includes("helad") || text.includes("gelateria")) {
    addTag("🍦", "Gelateria");
  }

  // 6. Burgers
  if (name.includes("vrutal") || name.includes("mad mad") || name.includes("quinoa") || text.includes("burger") || text.includes("hamburg") || text.includes("junk food")) {
    addTag("🍔", "Burgers");
  }

  // 7. Pizza
  if (name.includes("blu bar") || text.includes("pizza") || text.includes("pizzeria")) {
    addTag("🍕", "Pizza");
  }

  // 8. Italian / Pasta
  if ((text.includes("itali") || text.includes("pasta") || text.includes("lasagn") || text.includes("spaghetti") || text.includes("ravioli")) && !text.includes("pizza")) {
    addTag("🍝", "Italian");
  }

  // 9. Mexican / Tacos
  if (name.includes("gallo santo") || text.includes("taco") || text.includes("mexic") || text.includes("burrito") || text.includes("quesadilla") || text.includes("guacamole")) {
    addTag("🌮", "Mexican");
  }

  // 10. Japanese & Sushi
  if (name.includes("roots & rolls") || name.includes("desoriente") || text.includes("sushi") || text.includes("maki") || text.includes("nigiri") || text.includes("japan") || text.includes("japones")) {
    addTag("🍣", "Japanese & Sushi");
  }

  // 11. Asian & Ramen
  if (text.includes("ramen") || text.includes("noodle") || text.includes("thai") || text.includes("viet") || text.includes("pho") || text.includes("pad thai") || text.includes("wok") || (text.includes("asian") && !text.includes("sushi"))) {
    addTag("🍜", "Asian & Ramen");
  }

  // 12. Kebab
  if (text.includes("kebab") || text.includes("shawarma") || text.includes("doner") || text.includes("döner")) {
    addTag("🥙", "Kebab");
  }

  // 13. Falafel & Middle Eastern
  if (name.includes("good shit") || text.includes("falafel") || text.includes("hummus") || text.includes("pita") || text.includes("orient") || text.includes("lebanese") || text.includes("libanes")) {
    addTag("🧆", "Falafel & Middle Eastern");
  }

  // 14. Paella & Rice
  if (name.includes("bubita") || text.includes("paella") || text.includes("arros") || text.includes("arroz") || text.includes("rice")) {
    addTag("🥘", "Paella & Rice");
  }

  // 15. Indian
  if (text.includes("curry") || text.includes("india") || text.includes("masala") || text.includes("tandoori") || text.includes("nepal")) {
    addTag("🍛", "Indian");
  }

  // 16. Tapas & Pinchos (olive icon)
  if (name.includes("perra verde") || name.includes("cactuscat") || text.includes("tapas") || text.includes("tapa") || text.includes("pincho") || text.includes("pintxo") || text.includes("platet") || text.includes("bistrot") || text.includes("mediterranean") || text.includes("spanish") || text.includes("catalan")) {
    addTag("🫒", "Tapas");
  }

  // 17. BBQ & Grill (grill flame - never meat)
  if (text.includes("grill") || text.includes("bbq") || text.includes("barbacoa") || text.includes("steak") || text.includes("brasa") || text.includes("parrilla")) {
    addTag("🔥", "Grill & BBQ");
  }

  // 18. Poke & Salads
  if (text.includes("poke") || text.includes("bowl") || text.includes("salad") || text.includes("amanida") || text.includes("ensalada") || text.includes("raw") || text.includes("organic")) {
    addTag("🥗", "Poke & Salads");
  }

  // 19. Beer / Craft beer
  if (name.includes("ale & hop") || text.includes("craft beer") || text.includes("cervesa") || text.includes("cerveza") || text.includes("brew") || text.includes("pub")) {
    addTag("🍺", "Craft Beer");
  }

  // 20. Cocktails & Bar
  if (text.includes("cocktail") || text.includes("coctel") || text.includes("copas") || text.includes("drinks") || tags.includes("bar") || tags.includes("pub")) {
    addTag("🍸", "Cocktails & Bar");
  }

  // 21. Chinese & Dumplings
  if (
    text.includes("dumpling") ||
    text.includes("gyoza") ||
    text.includes("dim sum") ||
    text.includes("chinese") ||
    text.includes("xines") ||
    text.includes("xina") ||
    text.includes("chino") ||
    text.includes("china") ||
    text.includes("canton")
  ) {
    addTag("🥟", "Chinese & Dumplings");
  }

  // Fallback if none matched
  if (result.length === 0) {
    if (text.includes("cafe") || text.includes("cafeteria")) addTag("☕", "Café");
    else if (text.includes("bar") || text.includes("pub")) addTag("🍸", "Cocktails & Bar");
  }

  return result;
}

export function RestaurantDetailPane({
  restaurant,
  userCoords,
  hasRealGps,
  onClose,
  onOpenMenu,
  onUploadMenu,
  onUpdateRestaurant,
}: {
  restaurant: RestaurantCandidate;
  userCoords?: { lat: number; lng: number };
  hasRealGps?: boolean;
  onClose: () => void;
  onOpenMenu: (restaurant: RestaurantCandidate) => void;
  onUploadMenu: (restaurant: RestaurantCandidate) => void;
  onUpdateRestaurant?: (updated: RestaurantCandidate) => void;
}) {
  const language = useLanguage();
  const { user } = useAuth();
  const openStatus = evaluateOpeningHours(restaurant.openingHours);
  const [transit, setTransit] = useState<TransitEstimate>();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [pendingAuthAction, setPendingAuthAction] = useState<"liked" | "want_to_go" | "lists" | "edit" | null>(null);

  useEffect(() => {
    if (!hasRealGps || !userCoords || !restaurant.latitude || !restaurant.longitude) {
      setTransit(undefined);
      return;
    }
    let cancelled = false;
    void getTransitEstimate(userCoords, {
      lat: restaurant.latitude,
      lng: restaurant.longitude,
    }).then((est) => {
      if (!cancelled) setTransit(est);
    });
    return () => {
      cancelled = true;
    };
  }, [hasRealGps, userCoords, restaurant.latitude, restaurant.longitude]);

  const diet = getRestaurantDiet(restaurant);
  const cuisineTags = getCuisineTags(restaurant);

  const [brokenPhoto, setBrokenPhoto] = useState<string>();
  const photo = restaurant.imageUrl !== brokenPhoto ? restaurant.imageUrl : undefined;
  const [loadingMenu, setLoadingMenu] = useState(false);
  const [isLikedState, setIsLikedState] = useState(() => Boolean(user) && isLiked(restaurant.id));
  const [isWantToGoState, setIsWantToGoState] = useState(() => Boolean(user) && isWantToGo(restaurant.id));
  const [isListModalOpen, setIsListModalOpen] = useState(false);
  const [copiedAddress, setCopiedAddress] = useState(false);
  const [copiedShare, setCopiedShare] = useState(false);

  useEffect(() => {
    setIsLikedState(Boolean(user) && isLiked(restaurant.id));
    setIsWantToGoState(Boolean(user) && isWantToGo(restaurant.id));
    setCopiedAddress(false);
    setCopiedShare(false);
  }, [restaurant.id, user]);

  useEffect(() => {
    const handleUpdate = () => {
      setIsLikedState(Boolean(user) && isLiked(restaurant.id));
      setIsWantToGoState(Boolean(user) && isWantToGo(restaurant.id));
    };
    window.addEventListener("vt-user-lists-updated", handleUpdate);
    return () => window.removeEventListener("vt-user-lists-updated", handleUpdate);
  }, [restaurant.id, user]);

  const handleToggleLiked = () => {
    if (!user) {
      setPendingAuthAction("liked");
      setShowAuthModal(true);
      return;
    }
    const next = toggleLiked(restaurant.id);
    setIsLikedState(next);
  };

  const handleToggleWantToGo = () => {
    if (!user) {
      setPendingAuthAction("want_to_go");
      setShowAuthModal(true);
      return;
    }
    const next = toggleWantToGo(restaurant.id);
    setIsWantToGoState(next);
  };

  const handleOpenLists = () => {
    if (!user) {
      setPendingAuthAction("lists");
      setShowAuthModal(true);
      return;
    }
    setIsListModalOpen(true);
  };

  const handleOpenEdit = () => {
    if (!user) {
      setPendingAuthAction("edit");
      setShowAuthModal(true);
      return;
    }
    setIsEditModalOpen(true);
  };

  const handleShare = async () => {
    const shareUrl = `${window.location.origin}/restaurant/${encodeURIComponent(restaurant.id)}`;
    const shareData = {
      title: `${restaurant.name} | Vegan Tools`,
      text: `${restaurant.name}${restaurant.address ? ` - ${shortAddress(restaurant.address)}` : ""}`,
      url: shareUrl,
    };
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // User cancelled share
      }
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    }
  };

  useEffect(() => {
    saveCachedRestaurant(restaurant);
  }, [restaurant]);

  const handleCopyAddress = async () => {
    if (!restaurant.address) return;
    try {
      await navigator.clipboard.writeText(shortAddress(restaurant.address));
      setCopiedAddress(true);
      setTimeout(() => setCopiedAddress(false), 2000);
    } catch {
      // Fallback silently
    }
  };

  useAnnouncement(copiedAddress ? tx("Address copied!") : copiedShare ? tx("Copied!") : undefined);

  const directionsUrl = getDirectionsUrl(restaurant);

  return (
    <div className="restaurant-detail-pane" role="region" aria-label={restaurant.name}>
      {photo && <img className="detail-photo" src={photo} alt="" onError={() => setBrokenPhoto(photo)} />}
      <button
        type="button"
        className="detail-pane-close"
        onClick={onClose}
        aria-label={tx("Close")}
        title={tx("Close")}
      >
        <X size={22} aria-hidden="true" />
      </button>

      <div className="detail-pane-body">
        <header className="detail-heading">
          <h2>
            <Link to={`/restaurant/${encodeURIComponent(restaurant.id)}`} title={tx("View full details")}>
              {restaurant.name}
            </Link>
          </h2>
          {restaurant.rating ? <Rating value={restaurant.rating} /> : null}
        </header>
        {cuisineTags.length > 0 && (
          <p className="detail-cuisines">{cuisineTags.map((cuisine) => tx(cuisine.label)).join(" · ")}</p>
        )}

        <div className="detail-tags">
          {diet && <DietTag diet={diet} />}
          <span className="detail-saves">
            <button
              type="button"
              className="icon-button detail-like"
              onClick={handleToggleLiked}
              title={tx("Liked")}
              aria-label={tx("Liked")}
              aria-pressed={isLikedState}
            >
              <Heart size={21} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={handleToggleWantToGo}
              title={tx("Want to go")}
              aria-label={tx("Want to go")}
              aria-pressed={isWantToGoState}
            >
              <Bookmark size={21} aria-hidden="true" />
            </button>
            <button type="button" className="icon-button" onClick={handleOpenLists} title={tx("Lists")} aria-label={tx("Lists")}>
              <FolderPlus size={21} aria-hidden="true" />
            </button>
            <button
              type="button"
              className="icon-button"
              onClick={() => void handleShare()}
              title={copiedShare ? tx("Copied!") : tx("Share")}
              aria-label={copiedShare ? tx("Copied!") : tx("Share")}
            >
              {copiedShare ? <Check size={21} aria-hidden="true" /> : <Share2 size={21} aria-hidden="true" />}
            </button>
          </span>
        </div>

        {restaurant.address && (
          <button
            type="button"
            className="detail-info-row"
            aria-label={`${tx("Copy address")}: ${shortAddress(restaurant.address)}`}
            onClick={() => void handleCopyAddress()}
            title={tx("Copy address")}
          >
            <MapPin size={20} aria-hidden="true" />
            <span>{shortAddress(restaurant.address)}</span>
            {copiedAddress ? <Check size={16} aria-hidden="true" /> : <Copy size={16} aria-hidden="true" />}
          </button>
        )}

        {restaurant.openingHours && (
          <div className="detail-info-row">
            <Clock size={20} aria-hidden="true" />
            <span>
              {openStatus !== undefined && (
                <strong className={`detail-hours-status ${openStatus ? "open" : "closed"}`}>
                  {openStatus ? tx("Open now") : tx("Closed now")}
                </strong>
              )}
              {formatOpeningHours(restaurant.openingHours, language).map((line) => (
                <span key={line} className="detail-hours-line">{line}</span>
              ))}
            </span>
          </div>
        )}

        {/* Only with the person's real position */}
        {transit && (
          <div className="detail-info-row">
            {transit.mode === "walking" ? <Footprints size={20} aria-hidden="true" /> : <Car size={20} aria-hidden="true" />}
            <span>
              <strong>{transit.formattedDuration}</strong>{" "}
              ({transit.formattedDistance} {transit.mode === "walking" ? tx("a peu") : tx("en cotxe")})
            </span>
          </div>
        )}

        <div className="detail-actions-grid">
          <button
            type="button"
            className="primary-button action-btn-menu"
            disabled={loadingMenu}
            onClick={async () => {
              setLoadingMenu(true);
              try {
                await onOpenMenu(restaurant);
              } finally {
                setLoadingMenu(false);
              }
            }}
          >
            {loadingMenu ? <LoaderCircle className="spin" /> : <Utensils aria-hidden="true" />}
            <span>{tx("Menu")}</span>
          </button>

          {restaurant.websiteUrl && (
            <a
              href={restaurant.websiteUrl}
              target="_blank"
              rel="noreferrer"
              className="secondary-button action-btn-web"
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
            className="secondary-button action-btn-map"
          >
            <Navigation aria-hidden="true" />
            <span>{tx("Directions")}</span>
          </a>

          <Link
            to={`/restaurant/${encodeURIComponent(restaurant.id)}`}
            className="secondary-button action-btn-page"
            title={tx("View full details")}
          >
            <Info aria-hidden="true" />
            <span>{tx("Full details")}</span>
          </Link>
        </div>

        {/* Community Reviews & Leaf Ratings Section */}
        <RestaurantReviews restaurant={restaurant} />

        {/* Custom Lists Selection Modal */}
        <ListSelectModal
          isOpen={isListModalOpen}
          restaurantId={restaurant.id}
          restaurantName={restaurant.name}
          onClose={() => setIsListModalOpen(false)}
        />

        {/* Add / Upload menu option */}
        <div className="detail-upload-card">
          <p>{tx("Want to add or update this restaurant's menu?")}</p>
          <button
            type="button"
            className="secondary-button compact-upload-btn"
            onClick={() => onUploadMenu(restaurant)}
          >
            <Upload aria-hidden="true" />
            <span>{tx("Upload the menu (photos or PDF)")}</span>
          </button>
        </div>

        {/* Community edit / report closed button */}
        <div className="detail-suggest-row">
          <button
            type="button"
            className="detail-suggest-btn"
            onClick={handleOpenEdit}
            title={tx("Edit restaurant details or report closed")}
          >
            <Pencil aria-hidden="true" size={14} />
            <span>{tx("Edit restaurant or report closed")}</span>
          </button>
        </div>

        <EditRestaurantModal
          isOpen={isEditModalOpen}
          restaurant={restaurant}
          onClose={() => setIsEditModalOpen(false)}
          onSaved={(updated) => {
            setIsEditModalOpen(false);
            onUpdateRestaurant?.(updated);
          }}
        />

        <AuthDialog
          isOpen={showAuthModal}
          title={pendingAuthAction === "edit" ? tx("Sign in to edit this place") : tx("Sign in to save this place")}
          subtitle={
            pendingAuthAction === "edit"
              ? tx("Your corrections help the whole community.")
              : tx("Keep your places in lists and find them again.")
          }
          onClose={() => {
            setShowAuthModal(false);
            setPendingAuthAction(null);
          }}
          onSuccess={() => {
            setShowAuthModal(false);
            if (pendingAuthAction === "liked") {
              const next = toggleLiked(restaurant.id);
              setIsLikedState(next);
            } else if (pendingAuthAction === "want_to_go") {
              const next = toggleWantToGo(restaurant.id);
              setIsWantToGoState(next);
            } else if (pendingAuthAction === "lists") {
              setIsListModalOpen(true);
            } else if (pendingAuthAction === "edit") {
              setIsEditModalOpen(true);
            }
            setPendingAuthAction(null);
          }}
        />
      </div>
    </div>
  );
}
