import { useEffect, useState, type ReactNode } from "react";
import type {
  RestaurantCandidate,
  RestaurantReview,
  RestaurantReviewStats,
} from "@vegan-tools/domain";
import { blendRatings, externalRatingWeight, isProvisionalRating } from "@vegan-tools/domain";
import { Bookmark, Heart, Leaf, LoaderCircle } from "lucide-react";
import { deleteRestaurantReview, getRestaurantReviews } from "../api";
import { useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { formatDay, formatShortDate } from "../utils/date";
import { deleteVisitLog, getLogsForRestaurant, syncUserDiaryFromCloud, useDiaryLogs, type RestaurantVisitLog } from "../utils/diary";
import { formatRating } from "../utils/rating";
import { useSavedPlace } from "../utils/savedPlace";
import { AuthDialog } from "./AuthDialog";
import { LogVisitModal } from "./LogVisitModal";
import { CATEGORY_FILTERS } from "./FilterPills";
import { PhotoStrip } from "./PhotoStrip";
import { Rating } from "./Rating";
import { YourVisits } from "./YourVisits";
import "./RestaurantReviews.css";

interface RestaurantReviewsProps {
  restaurant: RestaurantCandidate;
  /** Dishes of its menu, to suggest them in the visit. */
  menuDishes?: string[];
  /** The rating of the place with its reviews in it (0: none). It is shown once, next to the name. */
  onRating?: (rating: number) => void;
  /** What goes above what others say. */
  children?: ReactNode;
}

/** What people say they are. The colour of their initial is the one of the same diet on the map. */
const LIFESTYLE_LABELS: Record<string, string> = { vegan: "Vegan", vegetarian: "Vegetarian", "non-veg": "Non-veg", non_veg: "Non-veg" };

/** What opening one's visits waits for what was written on other devices. */
const DIARY_WAIT_MS = 2_000;

/**
 * What the person has to do with the place (has been, likes it, wants to go), and what others say.
 * One per place: on the map the panel stays when the place changes, and a review must not follow it.
 */
export function RestaurantReviews(props: RestaurantReviewsProps) {
  return <PlaceReviews key={props.restaurant.id} {...props} />;
}

function PlaceReviews({ restaurant, menuDishes, onRating, children }: RestaurantReviewsProps) {
  const language = useLanguage();
  const { user, token } = useAuth();

  const [reviews, setReviews] = useState<RestaurantReview[]>([]);
  const [stats, setStats] = useState<RestaurantReviewStats>({
    averageLeaves: 0,
    totalReviews: 0,
    distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
  });
  const [loading, setLoading] = useState(true);
  /** What to do once signed in. */
  const [pendingAction, setPendingAction] = useState<"visit" | "liked" | "wantToGo">();
  const [isFormOpen, setIsFormOpen] = useState(false);
  const [editedVisit, setEditedVisit] = useState<RestaurantVisitLog>();
  /** To correct a review whose visit is not known, without making up a day for it. */
  const [isUndated, setIsUndated] = useState(false);
  const [hasJustSignedIn, setHasJustSignedIn] = useState(false);
  const [isVisitsOpen, setIsVisitsOpen] = useState(false);
  const [isFindingVisits, setIsFindingVisits] = useState(false);
  const saved = useSavedPlace(restaurant.id, Boolean(user));
  // The last one first. One without a date counts from the day it was written.
  const visits = useDiaryLogs(user?.id, token)
    .filter((log) => log.restaurantId === restaurant.id)
    .sort((a, b) => (b.visitDate ?? b.createdAt).localeCompare(a.visitDate ?? a.createdAt));

  const fetchReviews = async () => {
    try {
      setLoading(true);
      const res = await getRestaurantReviews(restaurant.id);
      setReviews(res.reviews);
      setStats(res.stats);
    } catch {
      // Offline / error fallback
    } finally {
      setLoading(false);
    }
  };

  useEffect(() => {
    void fetchReviews();
  }, [restaurant.id]);

  const myReview = user ? reviews.find((r) => r.userId === user.id) : undefined;
  // There is one review per place, and a new one replaces it: the dialog starts from what it says now,
  // also when it is still waiting to be sent.
  const unsentReview = visits.find((log) => log.unpublishedReview)?.unpublishedReview;
  const currentReview = unsentReview ?? myReview;

  const otherReviews = reviews.filter((review) => review !== myReview);
  const myRating = visits[0]?.rating ?? myReview?.leavesScore;
  const myDay = visits[0]?.visitDate ?? (visits.length === 0 ? myReview?.createdAt : undefined);

  const isEditingLast = editedVisit !== undefined && editedVisit.id === visits[0]?.id;

  const openForm = (visit?: RestaurantVisitLog, undated = false) => {
    setIsVisitsOpen(false);
    setEditedVisit(visit);
    setIsUndated(undated);
    setIsFormOpen(true);
  };

  /** First what was written on other devices, so that no correction starts from an old copy. */
  const openVisits = async () => {
    if (!user || isFindingVisits) return;
    const hadUnsentReview = Boolean(unsentReview);
    setIsFindingVisits(true);
    await Promise.race([
      syncUserDiaryFromCloud(user.id, token),
      new Promise((resolve) => setTimeout(resolve, DIARY_WAIT_MS)),
    ]);
    setIsFindingVisits(false);
    if (hadUnsentReview) void fetchReviews();
    if (myReview || getLogsForRestaurant(restaurant.id, user.id).length > 0) setIsVisitsOpen(true);
    else openForm();
  };

  useEffect(() => {
    if (!hasJustSignedIn || !user || !token) return;
    setHasJustSignedIn(false);
    void openVisits();
  }, [hasJustSignedIn, user, token]);

  const run = (action: "visit" | "liked" | "wantToGo") => {
    if (!user || (action === "visit" && !token)) setPendingAction(action);
    else if (action === "liked") saved.toggleLiked();
    else if (action === "wantToGo") saved.toggleWantToGo();
    else if (myRating) void openVisits();
    else openForm();
  };

  const handleDeleteReview = async () => {
    if (!token || !myReview) return;
    if (!confirm(tx("Are you sure you want to delete your review?"))) return;
    try {
      await deleteRestaurantReview(restaurant.id, token);
      setIsVisitsOpen(false);
      void fetchReviews();
    } catch {
      alert(tx("Failed to delete review"));
    }
  };

  const external = restaurant.externalRating;
  const externalWeight = externalRatingWeight(external);
  const shownRating = blendRatings(external?.rating, stats.averageLeaves, stats.totalReviews, externalWeight) ?? 0;
  const provisional = Boolean(external) && isProvisionalRating(stats.totalReviews, externalWeight);

  useEffect(() => {
    onRating?.(shownRating);
  }, [shownRating]);

  return (
    <div className="reviews">
      <div className="your-place">
        <button
          type="button"
          className={myRating ? "is-rated" : undefined}
          aria-label={
            myRating
              ? `${tx("Your visits")}: ${[`${formatRating(myRating, language)} ${tx("out of 5 leaves")}`, myDay && formatDay(myDay, language)].filter(Boolean).join(", ")}`
              : undefined
          }
          onClick={() => run("visit")}
          aria-busy={isFindingVisits}
        >
          {isFindingVisits ? (
            <LoaderCircle size={25} className="spin" aria-hidden="true" />
          ) : myRating ? (
            <Rating value={myRating} />
          ) : (
            <Leaf size={25} aria-hidden="true" />
          )}
          <span>{myRating && myDay ? formatDay(myDay, language) : tx("Been here")}</span>
        </button>
        <button type="button" className="your-place-like" onClick={() => run("liked")} aria-pressed={saved.liked}>
          <Heart size={25} aria-hidden="true" />
          <span>{tx("Liked")}</span>
        </button>
        <button type="button" onClick={() => run("wantToGo")} aria-pressed={saved.wantToGo}>
          <Bookmark size={25} aria-hidden="true" />
          <span>{tx("Want to go")}</span>
        </button>
      </div>

      <div className="reviews-main">
        {children}
        <section className="reviews-list">
          <h2 className="reviews-title sr-only">{tx("Reviews")}</h2>
          {provisional && external && (
            <p className="reviews-source">
              {tx("Provisional rating")} ·{" "}
              {external.sources.map((source, index) => (
                <span key={source.source}>
                  {index > 0 ? ", " : null}
                  <a href={source.sourceUrl} target="_blank" rel="noreferrer">
                    {source.sourceName}
                  </a>
                  {source.licenseUrl ? (
                    <>
                      {" "}
                      (<a href={source.licenseUrl} target="_blank" rel="noreferrer license">CC BY</a>)
                    </>
                  ) : null}
                </span>
              ))}
              {external.votes > 0 ? ` · ${external.votes} ${external.votes === 1 ? tx("vote") : tx("votes")}` : null}
            </p>
          )}

          {loading ? (
            <p className="reviews-empty" role="status">
              <LoaderCircle className="spin" aria-hidden="true" /> {tx("Loading reviews…")}
            </p>
          ) : otherReviews.length === 0 ? (
            <p className="reviews-empty">
              {myReview ? tx("Nobody else has reviewed it yet.") : tx("This place has no community reviews yet.")}
            </p>
          ) : (
            <ul>
              {otherReviews.map((rev) => {
                const lifestyle = rev.userLifestyle ? LIFESTYLE_LABELS[rev.userLifestyle] : undefined;
                const tags = (rev.tags ?? []).map((id) => {
                  const known = CATEGORY_FILTERS.find((filter) => filter.id === id);
                  return known ? tx(known.labelKey) : id;
                });

                return (
                  <li key={rev.id} className="review">
                    <header>
                      <span className={`review-initial ${rev.userLifestyle ?? ""}`} aria-hidden="true">
                        {rev.userName.replace(/^@/, "").charAt(0).toUpperCase()}
                      </span>
                      <div>
                        <strong>{rev.userName}</strong>
                        <small>{[lifestyle && tx(lifestyle), formatShortDate(new Date(rev.createdAt), language)].filter(Boolean).join(" · ")}</small>
                      </div>
                      <Rating value={rev.leavesScore} />
                    </header>
                    {rev.comment && <p>{rev.comment}</p>}
                    {rev.photos && rev.photos.length > 0 && <PhotoStrip photos={rev.photos} />}
                    {tags.length > 0 && <p className="review-tags">{tags.join(" · ")}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </section>
      </div>

      {isVisitsOpen && user && (
        <YourVisits
          placeName={restaurant.name}
          visits={visits}
          review={myReview}
          onClose={() => setIsVisitsOpen(false)}
          onEdit={(visit) => openForm(visit, !visit)}
          onLogAnother={() => openForm()}
          onDelete={(visit) => {
            if (!confirm(tx("Are you sure you want to delete this visit?"))) return;
            deleteVisitLog(visit.id, user.id, token || undefined);
            if (visits.length === 1 && !myReview) setIsVisitsOpen(false);
          }}
          onDeleteReview={() => void handleDeleteReview()}
        />
      )}

      {isFormOpen && (
        <LogVisitModal
          restaurant={restaurant}
          initialLog={editedVisit}
          // What the review says now, for a new one not to erase it. An old visit keeps its own.
          initialRating={editedVisit ? undefined : currentReview?.leavesScore}
          initialNotes={!editedVisit || isEditingLast ? currentReview?.comment : undefined}
          isUndated={isUndated}
          isPublished={!editedVisit || isEditingLast}
          menuDishes={menuDishes}
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSaved={() => {
            setIsFormOpen(false);
            void fetchReviews();
          }}
        />
      )}

      {pendingAction && (
        <AuthDialog
          isOpen
          title={pendingAction === "visit" ? undefined : tx("Sign in to save this place")}
          subtitle={pendingAction === "visit" ? undefined : tx("Keep your places in lists and find them again.")}
          onClose={() => setPendingAction(undefined)}
          onSuccess={() => {
            if (pendingAction === "visit") setHasJustSignedIn(true);
            else saved.add(pendingAction);
            setPendingAction(undefined);
          }}
        />
      )}
    </div>
  );
}
