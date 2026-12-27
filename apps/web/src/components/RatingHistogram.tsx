/** How many visits have each rating. Pressing a bar, or dragging over some, filters the diary. */
import { useRef, useState, type PointerEvent } from "react";
import { X } from "lucide-react";
import { tx, useLanguage } from "../i18n";
import { getRatingHistogram, type RestaurantVisitLog } from "../utils/diary";
import { formatRange, RATING_STEPS, toRange, type RatingRange } from "../utils/rating";
import { Rating, RatingLeafMark } from "./Rating";

interface RatingHistogramProps {
  logs: RestaurantVisitLog[];
  range?: RatingRange;
  onRangeChange: (range?: RatingRange) => void;
}

export function RatingHistogram({ logs, range, onRangeChange }: RatingHistogramProps) {
  const language = useLanguage();
  const barsRef = useRef<HTMLDivElement>(null);
  const [drag, setDrag] = useState<{ from: number; to: number }>();
  const marked = drag ? toRange(drag.from, drag.to) : range;

  const stepAt = (event: PointerEvent) => {
    const { left, width } = barsRef.current!.getBoundingClientRect();
    const index = Math.floor(((event.clientX - left) / width) * RATING_STEPS.length);
    return RATING_STEPS[Math.min(Math.max(index, 0), RATING_STEPS.length - 1)]!;
  };

  const choose = (one: number, other: number) => {
    const isAgain = one === other && range?.min === one && range.max === one;
    onRangeChange(isAgain ? undefined : toRange(one, other));
  };

  return (
    <section>
      <div className="profile-heading">
        <h2>{tx("How I rate")}</h2>
        {range && (
          <button type="button" className="text-button" aria-label={`${tx("Remove the filter")}: ${formatRange(range, language)} ${tx("leaves")}`} onClick={() => onRangeChange(undefined)}>
            <span className="rating">{formatRange(range, language)}<RatingLeafMark /></span>
            <X size={18} aria-hidden="true" />
          </button>
        )}
      </div>
      <div className="histogram">
        <div
          ref={barsRef}
          className="histogram-bars"
          role="group"
          aria-label={tx("Visits by number of leaves")}
          onPointerDown={(event) => {
            if (event.button !== 0) return;
            event.currentTarget.setPointerCapture(event.pointerId);
            setDrag({ from: stepAt(event), to: stepAt(event) });
          }}
          onPointerMove={(event) => drag && setDrag({ ...drag, to: stepAt(event) })}
          onPointerUp={(event) => {
            if (!drag) return;
            setDrag(undefined);
            choose(drag.from, stepAt(event));
          }}
          // On a phone, moving up or down scrolls the page and chooses nothing.
          onPointerCancel={() => setDrag(undefined)}
        >
          {getRatingHistogram(logs).map(({ score, count, percentage }) => {
            const isMarked = !marked || (score >= marked.min && score <= marked.max);
            const label = `${score.toLocaleString(language)} ${score === 1 ? tx("leaf") : tx("leaves")}: ${count} ${count === 1 ? tx("visit") : tx("visits")}`;
            return (
              <button
                key={score}
                type="button"
                className={isMarked ? undefined : "is-out"}
                aria-pressed={Boolean(marked) && isMarked}
                aria-label={label}
                title={label}
                // With a pointer it is already chosen when it is lifted.
                onClick={(event) => event.detail === 0 && choose(score, score)}
              >
                <i className={count > 0 ? "has-visits" : undefined} style={{ height: count > 0 ? `${Math.max(percentage, 8)}%` : undefined }} />
              </button>
            );
          })}
        </div>
        <div className="histogram-ends">
          <Rating value={0.5} />
          <Rating value={5} />
        </div>
      </div>
    </section>
  );
}
