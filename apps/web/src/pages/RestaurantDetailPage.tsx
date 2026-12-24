/**
 * @file RestaurantDetailPage.tsx
 * @description Dedicated public page for an individual restaurant (/restaurant/:id).
 * The photo, the details and what can be done there, the reviews, and the visits of the person.
 */

import { useState, useEffect } from "react";
import { useParams, Link, useNavigate, useLocation } from "react-router-dom";
import {
  ArrowLeft,
  Bookmark,
  Check,
  Clock,
  Globe,
  Heart,
  Map as MapIcon,
  MapPin,
  Navigation,
  Share2,
  Trash2,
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
import { LeafRating } from "../components/LeafRating";
import { Rating } from "../components/Rating";
import { getDirectionsUrl } from "../utils/navigation";
import { getCachedRestaurant, saveCachedRestaurant } from "../utils/restaurantCache";
import { useSavedPlace } from "../utils/savedPlace";
import { PhotoStrip, RestaurantReviews } from "../components/RestaurantReviews";
import { AuthDialog } from "../components/AuthDialog";
import { useAuth } from "../auth";
import {
  deleteVisitLog,
  getLogsForRestaurant,
  useDiaryLogs,
} from "../utils/diary";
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
  const { user, token } = useAuth();

  const [restaurant, setRestaurant] = useState<RestaurantCandidate | null>(null);
  // The id, not a flag: a late answer must not mark the venue the person moved on to.
  const [closedId, setClosedId] = useState<string>();
  const [loading, setLoading] = useState(true);
  /** What to do once signed in. */
  const [pendingAction, setPendingAction] = useState<"edit" | "liked" | "wantToGo">();
  const [isEditModalOpen, setIsEditModalOpen] = useState(false);
  const [menuDishes, setMenuDishes] = useState<string[]>([]);
  const [copiedShare, setCopiedShare] = useState(false);
  const [ratingHere, setRatingHere] = useState<{ id: string; value: number }>();
  const [brokenPhoto, setBrokenPhoto] = useState<string>();
  const saved = useSavedPlace(restaurant?.id, Boolean(user));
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

  // Reactive diary logs scoped to user
  useDiaryLogs(user?.id, token);
  const visitLogs = id && user ? getLogsForRestaurant(id, user.id) : [];
  const datedVisitLogs = visitLogs.filter((log) => Boolean(log.visitDate));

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
  // Here a name with «vegan» in it is not enough to say that a place is vegan.
  const diet = getRestaurantDiet({ ...restaurant, isVegan: Boolean(restaurant.isVegan) });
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

  const runSignedIn = (action: "edit" | "liked" | "wantToGo") => {
    if (!user) setPendingAction(action);
    else if (action === "edit") setIsEditModalOpen(true);
    else if (action === "liked") saved.toggleLiked();
    else saved.toggleWantToGo();
  };

  const handleBack = () => {
    if (location.key !== "default" || (typeof window !== "undefined" && window.history.length > 1)) {
      navigate(-1);
    } else {
      navigate("/");
    }
  };

  const saves = [
    { action: "liked", label: tx("Liked"), Icon: Heart, isOn: saved.liked },
    { action: "wantToGo", label: tx("Want to go"), Icon: Bookmark, isOn: saved.wantToGo },
  ] as const;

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
        </div>

        <div className="place-heading">
          <h1>{restaurant.name}</h1>
          {rating ? <Rating value={rating} /> : null}
          <div className="place-kind">
            {diet && <DietTag diet={diet} />}
            {cuisines.length > 0 && <p>{cuisines.map((cuisine) => tx(cuisine.label)).join(" · ")}</p>}
          </div>
          {/* On a wide screen these two are buttons with their name, further down. */}
          <span className="detail-saves">
            {saves.map(({ action, label, Icon, isOn }) => (
              <button
                key={action}
                type="button"
                className={`icon-button ${action === "liked" ? "detail-like" : ""}`}
                onClick={() => runSignedIn(action)}
                aria-label={label}
                title={label}
                aria-pressed={isOn}
              >
                <Icon size={23} aria-hidden="true" />
              </button>
            ))}
          </span>
        </div>
      </header>

      {(closedId === restaurant.id || isPermanentlyClosedVenue(restaurant)) && (
        <p role="status" className="place-closed">{tx("This establishment is permanently closed.")}</p>
      )}

      <div className="place-columns">
        <section className="place-info">
          {restaurant.address && (
            <p className="detail-info-row">
              <MapPin size={20} aria-hidden="true" />
              <span>{shortAddress(restaurant.address)}</span>
            </p>
          )}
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
            <a href={directionsUrl} target="_blank" rel="noreferrer" className="secondary-button">
              <Navigation size={20} aria-hidden="true" />
              <span>{tx("Directions")}</span>
            </a>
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
            <button type="button" className="secondary-button" onClick={() => void handleShare()}>
              {copiedShare ? <Check size={20} aria-hidden="true" /> : <Share2 size={20} aria-hidden="true" />}
              <span>{copiedShare ? tx("Copied!") : tx("Share")}</span>
            </button>
          </div>

          <div className="place-saves">
            {saves.map(({ action, label, Icon, isOn }) => (
              <button key={action} type="button" className="secondary-button" onClick={() => runSignedIn(action)} aria-pressed={isOn}>
                <Icon size={20} aria-hidden="true" />
                <span>{label}</span>
              </button>
            ))}
          </div>
        </section>

        <RestaurantReviews
          restaurant={restaurant}
          menuDishes={menuDishes}
          onRating={(value) => setRatingHere({ id: restaurant.id, value })}
        >
          {user && datedVisitLogs.length > 0 && (
            <section>
              <h2>{tx("Visit diary")}</h2>
              <ul className="restaurant-visits-list card-list">
                {datedVisitLogs.map((log) => {
                  // Midnight here, not in UTC, which is the day before in America.
                  const date = new Date(`${log.visitDate!.slice(0, 10)}T00:00`);
                  const locale = language === "ca" ? "ca-ES" : "en-US";
                  const isThisYear = date.getFullYear() === new Date().getFullYear();
                  return (
                    <li key={log.id} className="visit">
                      <time dateTime={log.visitDate}>
                        <b>{date.getDate()}</b>
                        {date.toLocaleDateString(locale, { month: "short" })}
                        {!isThisYear && <span>{date.getFullYear()}</span>}
                      </time>
                      <div>
                        <LeafRating value={log.rating} size={17} />
                        {log.dishesTried && log.dishesTried.length > 0 && <p className="visit-dishes">{log.dishesTried.join(", ")}</p>}
                        {log.notes && <p>{log.notes}</p>}
                        {log.photos && log.photos.length > 0 && <PhotoStrip photos={log.photos} />}
                      </div>
                      <button
                        type="button"
                        className="icon-button"
                        onClick={() => {
                          if (confirm(tx("Are you sure you want to delete this visit?"))) {
                            deleteVisitLog(log.id, user.id, token || undefined);
                          }
                        }}
                        title={tx("Delete entry")}
                        aria-label={tx("Delete entry")}
                      >
                        <Trash2 size={18} aria-hidden="true" />
                      </button>
                    </li>
                  );
                })}
              </ul>
            </section>
          )}
        </RestaurantReviews>

        <p className="place-fix">
          {tx("Is anything wrong here?")}{" "}
          <button type="button" className="place-link" onClick={() => runSignedIn("edit")}>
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

      {pendingAction && (
        <AuthDialog
          isOpen
          title={pendingAction === "edit" ? tx("Sign in to edit this place") : tx("Sign in to save this place")}
          subtitle={
            pendingAction === "edit"
              ? tx("Your corrections help the whole community.")
              : tx("Keep your places in lists and find them again.")
          }
          onClose={() => setPendingAction(undefined)}
          onSuccess={() => {
            if (pendingAction === "edit") setIsEditModalOpen(true);
            else saved.add(pendingAction);
            setPendingAction(undefined);
          }}
        />
      )}
    </div>
  );
}
