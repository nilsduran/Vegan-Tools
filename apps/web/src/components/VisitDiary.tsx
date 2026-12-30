/** The visits of the person, to search and to filter. */
import { useMemo, useState } from "react";
import type { RestaurantReview } from "@vegan-tools/domain";
import { Filter, Search } from "lucide-react";
import { useAuth } from "../auth";
import { tx, useLanguage, type CatalanPhraseKey } from "../i18n";
import { getCuisineTags } from "../utils/cuisine";
import { deleteVisitLog, type RestaurantVisitLog } from "../utils/diary";
import { formatRating, RATING_STEPS, toRange, toRatingStep, type RatingRange } from "../utils/rating";
import { LogVisitModal } from "./LogVisitModal";
import { MonthEntries } from "./MonthEntries";
import { RatingLeafMark } from "./Rating";

/** The years to filter by, the last one first. */
const YEARS: string[] = [];
for (let year = Math.max(2027, new Date().getFullYear()); year >= 2026; year--) YEARS.push(String(year));

const cuisinesOf = (log: RestaurantVisitLog) =>
  getCuisineTags({ name: log.restaurantName, cuisine: log.cuisine }).map((tag) => tag.label);

interface VisitDiaryProps {
  /** The last one first. */
  logs: RestaurantVisitLog[];
  /** Undefined until they are known. */
  reviews?: RestaurantReview[];
  /** The ratings to show. The chart of the profile changes them too. */
  range?: RatingRange;
  onRangeChange: (range?: RatingRange) => void;
  onDeleted: () => void;
}

export function VisitDiary({ logs, reviews, range, onRangeChange, onDeleted }: VisitDiaryProps) {
  const language = useLanguage();
  const { user, token } = useAuth();
  const [search, setSearch] = useState("");
  const [isFiltering, setIsFiltering] = useState(false);
  const [year, setYear] = useState<string>();
  const [cuisine, setCuisine] = useState<CatalanPhraseKey>();
  const [edited, setEdited] = useState<RestaurantVisitLog>();

  const activeCount = [year, cuisine, range].filter(Boolean).length;
  const cuisines = useMemo(
    () => [...new Set(logs.flatMap(cuisinesOf))].sort((a, b) => tx(a).localeCompare(tx(b), language)),
    [logs, language],
  );

  const { min, max } = range ?? { min: 0.5, max: 5 };
  const steps = RATING_STEPS.map((step) => <option key={step} value={step}>{formatRating(step, language)}</option>);
  const query = search.trim().toLocaleLowerCase();
  const shown = logs.filter((log) => {
    const text = `${log.restaurantName} ${log.cuisine ?? ""} ${log.notes ?? ""} ${(log.dishesTried ?? []).join(" ")}`;
    return (
      (!year || log.visitDate?.startsWith(year)) &&
      (!cuisine || cuisinesOf(log).includes(cuisine)) &&
      (!range || (toRatingStep(log.rating) >= range.min && toRatingStep(log.rating) <= range.max)) &&
      (!query || text.toLocaleLowerCase().includes(query))
    );
  });

  const clear = () => {
    setSearch("");
    setYear(undefined);
    setCuisine(undefined);
    onRangeChange(undefined);
  };

  const remove = (log: RestaurantVisitLog) => {
    if (!user || !confirm(tx("Are you sure you want to delete this visit?"))) return;
    deleteVisitLog(log.id, user.id, token || undefined);
    onDeleted();
  };

  // Saving the last visit to a place replaces its review, which can say something the visit does not.
  const isLast = (log: RestaurantVisitLog) => logs.find((other) => other.restaurantId === log.restaurantId)?.id === log.id;
  const unpublishedOf = (log: RestaurantVisitLog) =>
    logs.find((other) => other.restaurantId === log.restaurantId && other.unpublishedReview)?.unpublishedReview;
  const reviewTextOf = (log: RestaurantVisitLog) =>
    isLast(log) ? (unpublishedOf(log) ?? reviews?.find((review) => review.restaurantId === log.restaurantId))?.comment : undefined;
  // Its text could be erased without the person having seen it.
  const isReviewUnknown = (log: RestaurantVisitLog) => !reviews && isLast(log) && !log.notes && !unpublishedOf(log);

  return (
    <>
      <div className="diary-find">
        <label className="search-field">
          <Search size={20} aria-hidden="true" />
          <input
            type="search"
            value={search}
            onChange={(event) => setSearch(event.target.value)}
            placeholder={tx("Restaurant, dish or note")}
            aria-label={tx("Search the diary")}
          />
        </label>
        <button
          type="button"
          className={activeCount > 0 ? "diary-filter is-active" : "diary-filter"}
          aria-expanded={isFiltering}
          aria-label={activeCount > 0 ? `${tx("Filter diary")} (${activeCount})` : tx("Filter diary")}
          onClick={() => setIsFiltering(!isFiltering)}
        >
          <Filter size={20} aria-hidden="true" />
          {activeCount > 0 && <span>{activeCount}</span>}
        </button>
      </div>

      {isFiltering && (
        <div className="diary-filters">
          <div role="group" aria-label={tx("Period")}>
            <p>{tx("Period")}</p>
            <div className="chips">
              {YEARS.map((value) => (
                <button key={value} type="button" className={`filter-pill ${year === value ? "active" : ""}`} aria-pressed={year === value} onClick={() => setYear(year === value ? undefined : value)}>
                  {value}
                </button>
              ))}
            </div>
          </div>
          <div role="group" aria-label={tx("Rating")}>
            <p>{tx("Rating")}</p>
            <div className="rating-range">
              {tx("From")}
              {/* An end that passes the other one takes it along. */}
              <select aria-label={tx("Lowest rating")} value={min} onChange={(event) => onRangeChange(toRange(Number(event.target.value), Math.max(max, Number(event.target.value))))}>
                {steps}
              </select>
              {tx("to")}
              <select aria-label={tx("Highest rating")} value={max} onChange={(event) => onRangeChange(toRange(Math.min(min, Number(event.target.value)), Number(event.target.value)))}>
                {steps}
              </select>
              <RatingLeafMark />
            </div>
          </div>
          {cuisines.length > 1 && (
            <div role="group" aria-label={tx("Cuisine")}>
              <p>{tx("Cuisine")}</p>
              <div className="chips">
                {cuisines.map((label) => (
                  <button key={label} type="button" className={`filter-pill ${cuisine === label ? "active" : ""}`} aria-pressed={cuisine === label} onClick={() => setCuisine(cuisine === label ? undefined : label)}>
                    {tx(label)}
                  </button>
                ))}
              </div>
            </div>
          )}
          {activeCount > 0 && shown.length > 0 && <button type="button" className="text-button" onClick={clear}>{tx("Clear filters")}</button>}
        </div>
      )}

      {shown.length === 0 ? (
        <div className="profile-empty">
          <h3>{tx("No visit matches.")}</h3>
          <button type="button" className="secondary-button" onClick={clear}>{tx("Show them all")}</button>
        </div>
      ) : (
        <MonthEntries
          entries={shown.map((log) => ({
            id: log.id,
            date: log.visitDate,
            restaurantId: log.restaurantId,
            restaurantName: log.restaurantName,
            rating: log.rating,
            content: (
              <>
                {log.dishesTried && log.dishesTried.length > 0 && <p className="entry-dishes">{log.dishesTried.join(" · ")}</p>}
                {log.notes && <p>{log.notes}</p>}
              </>
            ),
            actions: [
              { label: tx("Edit"), onClick: () => setEdited(log), isDisabled: isReviewUnknown(log) },
              { label: tx("Delete visit"), onClick: () => remove(log) },
            ],
          }))}
        />
      )}

      {edited && (
        <LogVisitModal
          isOpen
          restaurant={{
            id: edited.restaurantId,
            name: edited.restaurantName,
            address: edited.restaurantAddress,
            imageUrl: edited.restaurantImage,
            cuisine: edited.cuisine,
          }}
          initialLog={edited}
          initialNotes={reviewTextOf(edited)}
          onClose={() => setEdited(undefined)}
        />
      )}
    </>
  );
}
