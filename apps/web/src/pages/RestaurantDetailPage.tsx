/**
 * @file RestaurantDetailPage.tsx
 * @description Dedicated public page for an individual restaurant (/restaurant/:id).
 * The photo, the details, what the person has to do with the place, and the reviews.
 */

import { useState, useEffect } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  Check,
  Clock,
  Globe,
  Map as MapIcon,
  MapPin,
  Navigation,
  Share2,
  Utensils,
} from "lucide-react";
import {
  FEATURED_RESTAURANTS,
  isPermanentlyClosedVenue,
  evaluateOpeningHours,
  findCuratedMenu,
  getRestaurantDiet,
  shortAddress,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import { EditRestaurantModal } from "../components/EditRestaurantModal";
import {
  getCuratedRestaurants,
  getRecentRestaurantMenus,
  getRestaurantById,
  getRestaurantMenu,
  searchRestaurants,
} from "../api";
import { getCuisineIcon } from "../utils/cuisine-icon";
import { getCuisineTags } from "../components/RestaurantDetailPane";
import { CuisineGlyph } from "../components/CuisineGlyph";
import { DietTag } from "../components/DietTag";
import { Rating } from "../components/Rating";
import { getDirectionsUrl } from "../utils/navigation";
import { getCachedRestaurant, saveCachedRestaurant } from "../utils/restaurantCache";
import { RestaurantReviews } from "../components/RestaurantReviews";
import { AuthDialog } from "../components/AuthDialog";
import { useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { formatOpeningHours } from "../utils/openingHours";
import { useDocumentHead } from "../utils/seo";
import { useAnnouncement } from "../utils/announce";
import "./RestaurantDetailPage.css";

export function RestaurantDetailPage() {
  const { id } = useParams<{ id: string }>();
  const navigate = useNavigate();
  const location = useLocation();
  const language = useLanguage();
  const { user } = useAuth();

  const [restaurant, setRestaurant] = useState<RestaurantCandidate | null>(null);
  // The id, not a flag: a late answer must not mark the venue the person moved on to.
  const [closedId, setClosedId] = useState<string>();
  const [loading, setLoading] = useState(true);
  const [isAskingToSignIn, setIsAskingToSignIn] = useState(false);
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [menuDishes, setMenuDishes] = useState<string[]>([]);
  const [copiedShare, setCopiedShare] = useState(false);
  const [ratingHere, setRatingHere] = useState<{ id: string; value: number }>();
  const [brokenPhoto, setBrokenPhoto] = useState<string>();
  useAnnouncement(copiedShare ? tx("Copied!") : undefined);

  const cameFromHome = Boolean((location.state as { from?: string } | null)?.from === "home");

  useDocumentHead({
    title: restaurant ? restaurant.name : undefined,
    description: restaurant
      ? `${restaurant.name} — ${restaurant.isVegan ? (language === "ca" ? "Restaurant 100% vegà" : "100% vegan restaurant") : restaurant.isVegetarian ? (language === "ca" ? "Restaurant vegetarià" : "Vegetarian restaurant") : "Veg-friendly"}${restaurant.cuisine ? ` (${restaurant.cuisine})` : ""}${restaurant.address ? `. ${shortAddress(restaurant.address)}` : ""}`
      : undefined,
    image: restaurant?.imageUrl,
    path: id ? `/restaurant/${id}` : undefined,
    type: "article",
  });

  useEffect(() => {
    if (!id) return;
    let cancelled = false;
    setLoading(true);

    // 1. Check curated in-memory dataset first (instant)
    const found = FEATURED_RESTAURANTS.find((r) => r.id === id);
    if (found) {
      setRestaurant(found);
      saveCachedRestaurant(found);
      setLoading(false);
      // The one in the app does not have people's corrections.
      void getRestaurantById(id, () => {
        setClosedId(id);
      }).then((current) => {
        if (!current || cancelled) return;
        setRestaurant(current);
        saveCachedRestaurant(current);
      });
    } else {
      // 2. Check local client cache (instant)
      const cached = getCachedRestaurant(id);
      setRestaurant(cached ?? null);
      if (cached) setLoading(false);

      // 3. Query API by ID endpoint, curated list, or text search
      let isClosed = false;
      getRestaurantById(id, () => {
        isClosed = true;
        setClosedId(id);
      })
        .then((candidate) => {
          if (candidate) {
            setRestaurant(candidate);
            saveCachedRestaurant(candidate);
            return null;
          }
          return isClosed ? null : getCuratedRestaurants();
        })
        .then((curated) => {
          if (!curated) return null;
          const match = curated.find((c) => c.id === id);
          if (match) {
            setRestaurant(match);
            saveCachedRestaurant(match);
            return null;
          }
          return searchRestaurants(id);
        })
        .then((searchResults) => {
          // Only the same place: the first hit of a text search for an unknown id was
          // a random restaurant (a broken link showed a place in Bali).
          const sameId = id.replace(/^featured-/, "");
          const best = searchResults?.find((r) => r.id.replace(/^featured-/, "") === sameId);
          if (best) {
            setRestaurant(best);
            saveCachedRestaurant(best);
          }
        })
        .catch(() => {})
        .finally(() => setLoading(false));
    }

    // Load dishes for diary log dish picker
    const curatedMenu = findCuratedMenu(id, found?.name);
    if (curatedMenu && curatedMenu.sections && curatedMenu.sections.length > 0) {
      const dishes = curatedMenu.sections.flatMap((s) => s.items.map((item) => item.name));
      if (dishes.length > 0) {
        setMenuDishes(dishes);
      }
    } else {
      getRestaurantMenu(id)
        .then((menu) => {
          if (menu && menu.sections && menu.sections.length > 0) {
            const dishes = menu.sections.flatMap((s) => s.items.map((item) => item.name));
            if (dishes.length > 0) {
              setMenuDishes(dishes);
            }
          }
        })
        .catch(() => {});
    }

    // Attempt to load cached menu dishes for quick selection
    Promise.resolve(getRecentRestaurantMenus?.())
      .then((recent) => {
        if (Array.isArray(recent)) {
          const match = recent.find(
            (r) =>
              r.restaurant.id === id ||
              (found && r.restaurant.name.toLowerCase() === found.name.toLowerCase()),
          );
          if (match?.menu?.sections) {
            const dishes = match.menu.sections.flatMap((s) => s.items.map((item) => item.name));
            if (dishes.length > 0) {
              setMenuDishes(dishes);
            }
          }
        }
      })
      .catch(() => {});
    return () => {
      cancelled = true;
    };
  }, [id]);

  if (loading) {
    return (
      <div className="page restaurant-detail-page">
        <div className="page-loading-skeleton">
          <div className="page-loading-spinner" />
          <span>{tx("Loading restaurant details…")}</span>
        </div>
      </div>
    );
  }

  if (!restaurant) {
    const closed = closedId === id;
    return (
      <div className="page restaurant-detail-page">
        <div className="restaurant-not-found">
          <h1>{closed ? tx("This restaurant is permanently closed") : tx("Restaurant not found")}</h1>
          {!closed && <p>{tx("The requested dining spot could not be located.")}</p>}
          <Link to="/map" className="primary-button">
            <MapPin size={20} aria-hidden="true" />
            <span>{tx("Explore Map")}</span>
          </Link>
        </div>
      </div>
    );
  }

  const openStatus = restaurant.openingHours
    ? evaluateOpeningHours(restaurant.openingHours)
    : undefined;

  // Directions URL: standard geo: on mobile, Google Maps on desktop
  const directionsUrl = getDirectionsUrl(restaurant);
  const cuisines = getCuisineTags(restaurant).slice(0, 3);
  const diet = getRestaurantDiet(restaurant);
  const photo = restaurant.imageUrl !== brokenPhoto ? restaurant.imageUrl : undefined;
  const rating = (ratingHere?.id === restaurant.id && ratingHere.value) || restaurant.rating;
  const hours = restaurant.openingHours ? formatOpeningHours(restaurant.openingHours, language) : [];

  const handleShare = async () => {
    const shareUrl = window.location.href;
    const shareData = {
      title: `${restaurant.name} | Vegan Tools`,
      text: `${restaurant.name}${restaurant.address ? ` - ${shortAddress(restaurant.address)}` : ""}`,
      url: shareUrl,
    };
    if (typeof navigator !== "undefined" && navigator.share) {
      try {
        await navigator.share(shareData);
      } catch {
        // User cancelled
      }
    } else if (typeof navigator !== "undefined" && navigator.clipboard) {
      await navigator.clipboard.writeText(shareUrl);
      setCopiedShare(true);
      setTimeout(() => setCopiedShare(false), 2200);
    }
  };

  const handleBack = () => {
    if (location.key !== "default" || (typeof window !== "undefined" && window.history.length > 1)) {
      navigate(-1);
    } else {
      navigate("/");
    }
  };

  return (
    <div className="page restaurant-detail-page">
      <header className="place-hero">
        <div className="place-photo">
          {photo ? (
            <img src={photo} alt="" onError={() => setBrokenPhoto(photo)} />
          ) : (
            <CuisineGlyph emoji={getCuisineIcon(restaurant)} size={72} />
          )}
          <button type="button" className="place-back" onClick={handleBack} aria-label={tx("Back")} title={tx("Back")}>
            <ArrowLeft size={22} aria-hidden="true" />
          </button>
          <button
            type="button"
            className="place-share"
            onClick={() => void handleShare()}
            aria-label={copiedShare ? tx("Copied!") : tx("Share")}
            title={copiedShare ? tx("Copied!") : tx("Share")}
          >
            {copiedShare ? <Check size={20} aria-hidden="true" /> : <Share2 size={20} aria-hidden="true" />}
          </button>
        </div>

        <div className="place-heading">
          <h1>{restaurant.name}</h1>
          {rating ? <Rating value={rating} /> : null}
          <div className="place-kind">
            {diet && <DietTag diet={diet} />}
            {cuisines.length > 0 && <p>{cuisines.map((cuisine) => tx(cuisine.label)).join(" · ")}</p>}
          </div>
        </div>
      </header>

      {(closedId === restaurant.id || isPermanentlyClosedVenue(restaurant)) && (
        <p role="status" className="place-closed">{tx("This establishment is permanently closed.")}</p>
      )}

      <div className="place-columns">
        <section className="place-info">
          <a href={directionsUrl} target="_blank" rel="noreferrer" className="detail-info-row detail-directions" title={tx("Directions")}>
            <MapPin size={20} aria-hidden="true" />
            {restaurant.address ? (
              <span>
                <span className="sr-only">{tx("Directions")}: </span>
                {shortAddress(restaurant.address)}
              </span>
            ) : (
              <span>{tx("Directions")}</span>
            )}
            <Navigation size={18} aria-hidden="true" />
          </a>
          {cameFromHome && (
            <p className="detail-info-row">
              <MapIcon size={20} aria-hidden="true" />
              <Link to={`/map?place=${encodeURIComponent(restaurant.id)}`} className="place-link">{tx("View on map")}</Link>
            </p>
          )}
          {restaurant.openingHours && (
            <div className={`detail-info-row ${hours.length === 1 ? "place-hours-inline" : ""}`}>
              <Clock size={20} aria-hidden="true" />
              <span>
                {openStatus !== undefined && (
                  <strong className={`detail-hours-status ${openStatus ? "open" : "closed"}`}>
                    {openStatus ? tx("Open now") : tx("Closed now")}
                  </strong>
                )}
                {hours.map((line) => (
                  <span key={line} className="detail-hours-line">{line}</span>
                ))}
              </span>
            </div>
          )}

          <div className="detail-actions-grid">
            <Link to={`/restaurant/${restaurant.id}/menu`} className="primary-button">
              <Utensils size={20} aria-hidden="true" />
              <span>{tx("Menu")}</span>
            </Link>
            {restaurant.websiteUrl && (
              <a href={restaurant.websiteUrl} target="_blank" rel="noreferrer" className="secondary-button">
                <Globe size={20} aria-hidden="true" />
                <span>
                  {/instagram\.com/i.test(restaurant.websiteUrl)
                    ? tx("Instagram")
                    : /facebook\.com/i.test(restaurant.websiteUrl)
                      ? tx("Facebook")
                      : tx("Website")}
                </span>
              </a>
            )}
          </div>
        </section>

        <RestaurantReviews
          restaurant={restaurant}
          menuDishes={menuDishes}
          onRating={(value) => setRatingHere({ id: restaurant.id, value })}
        />

        <p className="place-fix">
          {tx("Is anything wrong here?")}{" "}
          <button type="button" className="place-link" onClick={() => (user ? setIsEditModalOpen(true) : setIsAskingToSignIn(true))}>
            {tx("Correct the details")}
          </button>
        </p>
      </div>

      {/* Edit Restaurant Modal */}
      {isEditModalOpen && (
        <EditRestaurantModal
          isOpen={isEditModalOpen}
          restaurant={restaurant}
          onClose={() => setIsEditModalOpen(false)}
          onSaved={(updated, isClosed) => {
            setRestaurant(updated);
            saveCachedRestaurant(updated);
            setClosedId(isClosed ? updated.id : undefined);
          }}
        />
      )}

      {isAskingToSignIn && (
        <AuthDialog
          isOpen
          title={tx("Sign in to edit this place")}
          subtitle={tx("Your corrections help the whole community.")}
          onClose={() => setIsAskingToSignIn(false)}
          onSuccess={() => {
            setIsAskingToSignIn(false);
            setIsEditModalOpen(true);
          }}
        />
      )}
    </div>
  );
}
