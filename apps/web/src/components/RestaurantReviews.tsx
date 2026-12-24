import { useEffect, useState, type ReactNode } from "react";
import type {
  RestaurantCandidate,
  RestaurantReview,
  RestaurantReviewStats,
} from "@vegan-tools/domain";
import { blendRatings, externalRatingWeight, isProvisionalRating } from "@vegan-tools/domain";
import { LoaderCircle } from "lucide-react";
import { deleteRestaurantReview, getRestaurantReviews } from "../api";
import { useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { formatShortDate } from "../utils/date";
import { formatRating } from "../utils/rating";
import { getLogsForRestaurant, syncUserDiaryFromCloud, type RestaurantVisitLog } from "../utils/diary";
import { AuthDialog } from "./AuthDialog";
import { LeafRating } from "./LeafRating";
import { LogVisitModal } from "./LogVisitModal";
import { CATEGORY_FILTERS } from "./FilterPills";
import "./RestaurantReviews.css";

interface RestaurantReviewsProps {
  restaurant: RestaurantCandidate;
  /** Dishes of its menu, to suggest them in the visit. */
  menuDishes?: string[];
  /** The rating shown here, with the reviews in it (0: none), so that the place shows the same one everywhere. */
  onRating?: (rating: number) => void;
  /** What goes under the reviews. */
  children?: ReactNode;
}

/** What people say they are. The colour of their initial is the one of the same diet on the map. */
const LIFESTYLE_LABELS: Record<string, string> = { vegan: "Vegan", vegetarian: "Vegetarian", "non-veg": "Non-veg", non_veg: "Non-veg" };

/** What the edit button waits for the visits of other devices before it opens with those of this one. */
const DIARY_WAIT_MS = 2_000;

/** One per place: on the map the panel stays when the place changes, and a review must not follow it. */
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
  const [showAuthModal, setShowAuthModal] = useState(false);
  const [isFormOpen, setIsFormOpen] = useState(false);
  /** The leaves just tapped, for the dialog to start from. */
  const [tappedRating, setTappedRating] = useState<number>();
  const [editedVisit, setEditedVisit] = useState<RestaurantVisitLog>();
  const [isFindingVisit, setIsFindingVisit] = useState(false);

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
  const unsentReview = isFormOpen
    ? getLogsForRestaurant(restaurant.id, user?.id).find((log) => log.unpublishedReview)?.unpublishedReview
    : undefined;
  const currentReview = unsentReview ?? myReview;

  const handleOpenReviewForm = (rating?: number, visit?: RestaurantVisitLog) => {
    setTappedRating(rating);
    setEditedVisit(visit);
    if (!user || !token) {
      setShowAuthModal(true);
    } else {
      setIsFormOpen(true);
    }
  };

  /** Opens the last visit, so that a correction does not log one that did not happen. */
  const handleEditLastVisit = async () => {
    if (!user) return;
    setIsFindingVisit(true);
    await Promise.race([
      syncUserDiaryFromCloud(user.id, token),
      new Promise((resolve) => setTimeout(resolve, DIARY_WAIT_MS)),
    ]);
    setIsFindingVisit(false);
    const day = (visit: RestaurantVisitLog) => visit.visitDate ?? visit.createdAt;
    const [lastVisit] = getLogsForRestaurant(restaurant.id, user.id).sort((a, b) => day(b).localeCompare(day(a)));
    handleOpenReviewForm(undefined, lastVisit);
  };

  const handleDeleteReview = async () => {
    if (!token || !myReview) return;
    if (!confirm(tx("Are you sure you want to delete your review?"))) return;
    try {
      await deleteRestaurantReview(restaurant.id, token);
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
      <section className="reviews-rate leaves-to-rate">
        <h2>{myReview ? tx("Your review") : tx("Have you been here?")}</h2>
        <LeafRating
          value={myReview ? myReview.leavesScore : 0}
          interactive
          onChange={(rating) => handleOpenReviewForm(rating)}
          onConfirm={() => handleOpenReviewForm()}
          size={34}
          activeColor="var(--lime)"
          emptyColor="var(--on-green-soft)"
          ariaLabel={tx("Leaf rating")}
        />
        {myReview ? (
          <div className="reviews-rate-actions">
            <button type="button" className="reviews-edit" onClick={() => void handleEditLastVisit()} disabled={isFindingVisit}>
              {tx("Edit review")}
            </button>
            <button type="button" className="reviews-delete" aria-label={tx("Delete review")} onClick={() => void handleDeleteReview()}>
              {tx("Delete")}
            </button>
          </div>
        ) : (
          <p>{tx("Tap a leaf to rate it and log your visit.")}</p>
        )}
      </section>

      <div className="reviews-main">
        <header className="reviews-summary">
          <h2>{tx("Reviews")}</h2>
          {shownRating > 0 && (
            <div className="reviews-score">
              <strong aria-hidden="true">{formatRating(shownRating, language)}</strong>
              <div>
                <LeafRating value={shownRating} size={24} />
                {stats.totalReviews > 0 && (
                  <p>{stats.totalReviews === 1 ? tx("1 rating") : `${stats.totalReviews} ${tx("ratings")}`}</p>
                )}
                {provisional && external && (
                  <p>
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
              </div>
            </div>
          )}
        </header>

        <div className="reviews-list">
          {loading ? (
            <p className="reviews-empty" role="status">
              <LoaderCircle className="spin" aria-hidden="true" /> {tx("Loading reviews…")}
            </p>
          ) : reviews.length === 0 ? (
            <div className="reviews-empty">
              <h3>{tx("This place has no community reviews yet.")}</h3>
              <p>{tx("Be the first person to rate it!")}</p>
            </div>
          ) : (
            <ul className="card-list">
              {reviews.map((rev) => {
                const isMine = Boolean(user) && rev.userId === user?.id;
                const date = formatShortDate(new Date(rev.createdAt), language);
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
                        <small>{[isMine && tx("You"), lifestyle && tx(lifestyle), date].filter(Boolean).join(" · ")}</small>
                      </div>
                      <LeafRating value={rev.leavesScore} size={17} />
                    </header>
                    {rev.comment && <p>{rev.comment}</p>}
                    {rev.photos && rev.photos.length > 0 && <PhotoStrip photos={rev.photos} />}
                    {tags.length > 0 && <p className="review-tags">{tags.join(" · ")}</p>}
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {children && <div className="reviews-after">{children}</div>}
      </div>

      {isFormOpen && (
        <LogVisitModal
          restaurant={restaurant}
          initialLog={editedVisit}
          initialRating={tappedRating ?? currentReview?.leavesScore}
          initialNotes={currentReview?.comment}
          menuDishes={menuDishes}
          isOpen={isFormOpen}
          onClose={() => setIsFormOpen(false)}
          onSaved={() => {
            setIsFormOpen(false);
            void fetchReviews();
          }}
        />
      )}

      {/* Auth Modal when unauthenticated user tries to rate */}
      <AuthDialog
        isOpen={showAuthModal}
        onClose={() => setShowAuthModal(false)}
        onSuccess={() => {
          setShowAuthModal(false);
          setIsFormOpen(true);
        }}
      />
    </div>
  );
}

export function PhotoStrip({ photos }: { photos: string[] }) {
  return (
    <div className="photo-strip">
      {photos.map((src, index) => (
        <a key={index} href={src} target="_blank" rel="noreferrer">
          <img src={src} alt={`${tx("Photo")} ${index + 1}`} />
        </a>
      ))}
    </div>
  );
}
