/** How many visits have each rating, from half a leaf to five. */
import type { RestaurantVisitLog } from "../utils/diary";
import { getRatingHistogram } from "../utils/diary";
import { tx } from "../i18n";
import { Rating } from "./Rating";

export function RatingHistogram({ logs }: { logs: RestaurantVisitLog[] }) {
  const bins = getRatingHistogram(logs);
  const summary = bins.filter((bin) => bin.count > 0).map((bin) => `${bin.score}: ${bin.count}`).join(", ");
  return (
    <section>
      <div className="profile-heading">
        <h2>{tx("How I rate")}</h2>
      </div>
      <div className="histogram">
        <div className="histogram-bars" role="img" aria-label={`${tx("Visits by number of leaves")}. ${summary}`}>
          {bins.map((bin) => (
            <i
              key={bin.score}
              className={bin.count > 0 ? "has-visits" : undefined}
              style={{ height: bin.count > 0 ? `${Math.max(bin.percentage, 8)}%` : undefined }}
              title={`${bin.score} ${tx("leaves")}: ${bin.count} ${bin.count === 1 ? tx("visit") : tx("visits")}`}
            />
          ))}
        </div>
        <div className="histogram-ends">
          <Rating value={0.5} />
          <Rating value={5} />
        </div>
      </div>
    </section>
  );
}
