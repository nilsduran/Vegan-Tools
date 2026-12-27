/** The profile: who the person is, their favourites, their lists, and their diary and reviews in two tabs. */
import { useEffect, useRef, useState, type KeyboardEvent } from "react";
import { Link } from "react-router-dom";
import type { RestaurantReview } from "@vegan-tools/domain";
import { CalendarDays, ChevronRight, Heart, Leaf, LoaderCircle, MapPin, Settings } from "lucide-react";
import { deleteRestaurantReview, getUserReviews } from "../api";
import { useAuth, type AuthUser } from "../auth";
import { AuthDialog } from "../components/AuthDialog";
import { RestaurantBadgeIcon, VeganBadgeIcon, VegetarianBadgeIcon } from "../components/DietIcons";
import { MonthEntries } from "../components/MonthEntries";
import { Rating } from "../components/Rating";
import { RatingHistogram } from "../components/RatingHistogram";
import { Top4Restaurants } from "../components/Top4Restaurants";
import { UserListsSection } from "../components/UserListsSection";
import { VisitDiary } from "../components/VisitDiary";
import { tx } from "../i18n";
import { useLifestyle, type LifestyleIdentity } from "../lifestyle";
import { useDiaryLogs } from "../utils/diary";
import { findKnownPlace } from "../utils/known-place";
import type { RatingRange } from "../utils/rating";
import { useDocumentHead } from "../utils/seo";
import "./ProfilePage.css";

const LIFESTYLE_TAGS: Record<LifestyleIdentity, { label: string; className: string; Icon: typeof VeganBadgeIcon }> = {
  vegan: { label: "Vegan", className: "diet-tag", Icon: VeganBadgeIcon },
  vegetarian: { label: "Vegetarian", className: "diet-tag diet-tag--vegetarian", Icon: VegetarianBadgeIcon },
  "non-veg": { label: "Non Veg", className: "diet-tag diet-tag--mixed", Icon: RestaurantBadgeIcon },
};

const TABS = ["diary", "reviews"] as const;

export function ProfilePage() {
  useDocumentHead({
    title: tx("Profile"),
    description: tx("User profile, personal vegan restaurant diary and favorite spots."),
    path: "/profile",
    type: "profile",
  });
  const { user, token } = useAuth();
  return (
    <div className="page profile-page">
      {user ? <OwnProfile key={user.id} user={user} token={token} /> : <GuestProfile />}
    </div>
  );
}

function OwnProfile({ user, token }: { user: AuthUser; token: string | null }) {
  const logs = useDiaryLogs(user.id, token);
  const { signOut } = useAuth();
  const { lifestyle } = useLifestyle();
  const [reviews, setReviews] = useState<RestaurantReview[]>([]);
  const [reviewsStatus, setReviewsStatus] = useState<"loading" | "ready" | "failed">(token ? "loading" : "ready");
  const [deletingId, setDeletingId] = useState<string>();
  const [tab, setTab] = useState<(typeof TABS)[number]>("diary");
  const [range, setRange] = useState<RatingRange>();
  const tabsRef = useRef<HTMLDivElement>(null);

  const [attempt, setAttempt] = useState(0);
  // A visit publishes its review when it reaches the account: then there is something new to read.
  const unpublishedCount = logs.filter((log) => log.unpublishedReview).length;

  useEffect(() => {
    if (!token) return setReviewsStatus("ready");
    let isCurrent = true;
    getUserReviews(token)
      .then((loaded) => {
        if (!isCurrent) return;
        setReviews(loaded);
        setReviewsStatus("ready");
      })
      .catch(() => {
        // What was already loaded stays.
        if (isCurrent) setReviewsStatus((status) => (status === "ready" ? status : "failed"));
      });
    return () => {
      isCurrent = false;
    };
  }, [token, unpublishedCount, attempt]);

  // What was deleted had the focus.
  const focusTab = () => tabsRef.current?.querySelector<HTMLElement>("[aria-selected=true]")?.focus();

  const deleteReview = async (review: RestaurantReview) => {
    if (!token || !confirm(tx("Are you sure you want to delete your review?"))) return;
    setDeletingId(review.id);
    try {
      await deleteRestaurantReview(review.restaurantId, token);
      setReviews((current) => current.filter((item) => item.id !== review.id));
      focusTab();
    } catch {
      alert(tx("Failed to delete review"));
    } finally {
      setDeletingId(undefined);
    }
  };

  const changeTabWithArrows = (event: KeyboardEvent) => {
    if (event.key !== "ArrowLeft" && event.key !== "ArrowRight") return;
    const next = tab === "diary" ? "reviews" : "diary";
    setTab(next);
    tabsRef.current?.querySelector<HTMLElement>(`#tab-${next}`)?.focus();
  };

  const nameOf = (restaurantId: string) =>
    logs.find((log) => log.restaurantId === restaurantId)?.restaurantName ?? findKnownPlace(restaurantId)?.name ?? tx("Restaurant");

  const average = logs.reduce((sum, log) => sum + log.rating, 0) / logs.length;
  // An account that has not answered yet is not an empty one.
  const isUnknown = logs.length === 0 && reviewsStatus !== "ready";
  const isNew = logs.length === 0 && reviews.length === 0 && reviewsStatus === "ready";
  const tag = LIFESTYLE_TAGS[lifestyle];

  const waiting =
    reviewsStatus === "loading" ? (
      <p className="profile-note" role="status">
        <LoaderCircle size={20} className="spin" aria-hidden="true" /> {tx("Loading…")}
      </p>
    ) : (
      <div className="profile-note">
        <p>{tx("Your profile could not be loaded. Check the connection and try again.")}</p>
        <button type="button" className="secondary-button" onClick={() => { setReviewsStatus("loading"); setAttempt(attempt + 1); }}>{tx("Retry")}</button>
      </div>
    );

  return (
    <>
      <header className="profile-poster">
        <span className={tag.className}><tag.Icon size={18} />{tx(tag.label)}</span>
        <div className="profile-actions">
          <button type="button" onClick={() => void signOut()}>{tx("Sign out")}</button>
          <Link to="/settings" aria-label={tx("Settings")}>
            <Settings size={32} aria-hidden="true" />
          </Link>
        </div>
        <h1>{user.username || user.name}</h1>
        <ul className="profile-numbers">
          <li><b>{isUnknown ? "–" : logs.length}</b>{logs.length === 1 ? tx("visit") : tx("visits")}</li>
          <li><b>{reviewsStatus === "ready" ? reviews.length : "–"}</b>{reviewsStatus === "ready" && reviews.length === 1 ? tx("review") : tx("reviews")}</li>
          <li><b>{logs.length > 0 ? <Rating value={average} /> : "–"}</b>{tx("on average")}</li>
        </ul>
      </header>

      <Top4Restaurants />

      <div className="profile-columns">
        <aside>
          <UserListsSection nameOfPlace={nameOf} />
          {logs.length > 0 && <RatingHistogram logs={logs} range={range} onRangeChange={(next) => { setRange(next); setTab("diary"); }} />}
        </aside>

        {isNew ? (
          <section>
            <div className="profile-heading">
              <h2>{tx("Diary")}</h2>
            </div>
            <div className="profile-empty">
              <CalendarDays size={34} aria-hidden="true" />
              <h3>{tx("There are no visits yet")}</h3>
              <p>{tx("When you log the first one, you will find it here.")}</p>
              <Link to="/map" className="primary-button">
                <MapPin size={20} aria-hidden="true" />
                {tx("Find a restaurant")}
              </Link>
            </div>
          </section>
        ) : (
          <section>
            <div ref={tabsRef} className="profile-tabs" role="tablist" aria-label={tx("Diary and reviews")} onKeyDown={changeTabWithArrows}>
              {TABS.map((name) => (
                <button
                  key={name}
                  id={`tab-${name}`}
                  type="button"
                  role="tab"
                  aria-selected={tab === name}
                  aria-controls={`panel-${name}`}
                  tabIndex={tab === name ? 0 : -1}
                  onClick={() => setTab(name)}
                >
                  {name === "diary" ? tx("Diary") : tx("Reviews")}
                </button>
              ))}
            </div>
            {/* Hidden and not removed: the diary keeps its search and its filters. */}
            <div id="panel-diary" role="tabpanel" aria-labelledby="tab-diary" hidden={tab !== "diary"}>
              {logs.length > 0 ? (
                <VisitDiary logs={logs} reviews={reviewsStatus === "ready" ? reviews : undefined} range={range} onRangeChange={setRange} onDeleted={focusTab} />
              ) : isUnknown ? (
                waiting
              ) : (
                <p className="profile-note">{tx("There are no visits yet")}</p>
              )}
            </div>
            <div id="panel-reviews" role="tabpanel" aria-labelledby="tab-reviews" hidden={tab !== "reviews"}>
              {reviewsStatus !== "ready" ? (
                waiting
              ) : reviews.length === 0 ? (
                <p className="profile-note">{tx("You have not reviewed any restaurants yet.")}</p>
              ) : (
                <MonthEntries
                  entries={[...reviews]
                    .sort((a, b) => b.createdAt.localeCompare(a.createdAt))
                    .map((review) => ({
                      id: review.id,
                      date: review.createdAt,
                      restaurantId: review.restaurantId,
                      restaurantName: nameOf(review.restaurantId),
                      rating: review.leavesScore,
                      content: review.comment && <p>{review.comment}</p>,
                      actions: [
                        { label: tx("Delete review"), onClick: () => void deleteReview(review), isDisabled: deletingId === review.id },
                      ],
                    }))}
                />
              )}
            </div>
          </section>
        )}
      </div>
    </>
  );
}

function GuestProfile() {
  const [isSigningIn, setIsSigningIn] = useState(false);
  return (
    <>
      <header className="profile-poster is-guest">
        <h1>{tx("Your vegan diary")}</h1>
        <p>{tx("Keep where you have eaten, what you had and what you thought of it.")}</p>
        <button type="button" onClick={() => setIsSigningIn(true)}>{tx("Sign in / Create account")}</button>
      </header>

      <ul className="profile-reasons">
        <li>
          <Heart size={26} aria-hidden="true" />
          <div>
            <h2>{tx("Four favourites")}</h2>
            <p>{tx("The places you would recommend to anyone.")}</p>
          </div>
        </li>
        <li>
          <CalendarDays size={26} aria-hidden="true" />
          <div>
            <h2>{tx("A diary of visits")}</h2>
            <p>{tx("The dishes and the notes of each visit.")}</p>
          </div>
        </li>
        <li>
          <Leaf size={26} aria-hidden="true" />
          <div>
            <h2>{tx("Reviews with leaves")}</h2>
            <p>{tx("They help other people find where to eat.")}</p>
          </div>
        </li>
      </ul>

      {/* Language and theme work without an account. */}
      <ul className="card-list profile-rows">
        <li>
          <Link to="/settings">
            <Settings size={21} aria-hidden="true" />
            <span>{tx("Settings")}</span>
            <em>{tx("Language and theme")}</em>
            <ChevronRight size={19} aria-hidden="true" />
          </Link>
        </li>
      </ul>

      <AuthDialog isOpen={isSigningIn} onClose={() => setIsSigningIn(false)} />
    </>
  );
}
