/** Visits or reviews by month, the last one first: the two lists of the profile. */
import { useState, type ReactNode } from "react";
import { Link } from "react-router-dom";
import { Ellipsis } from "lucide-react";
import { tx, useLanguage, type Language } from "../i18n";
import { Rating } from "./Rating";

export interface Entry {
  id: string;
  /** A day (YYYY-MM-DD) or a moment. Without one it goes last. */
  date?: string;
  restaurantId: string;
  restaurantName: string;
  rating: number;
  content?: ReactNode;
  actions: Array<{ label: string; onClick: () => void; isDisabled?: boolean }>;
}

// A plain day is a day here, not in UTC.
const toDate = (date: string) => new Date(date.length === 10 ? `${date}T00:00` : date);
const locale = (language: Language) => (language === "ca" ? "ca-ES" : "en-US");

function monthName(date: string | undefined, language: Language) {
  if (!date) return tx("No date");
  const day = toDate(date);
  const isThisYear = day.getFullYear() === new Date().getFullYear();
  return day.toLocaleDateString(locale(language), { month: "long", year: isThisYear ? undefined : "numeric" });
}

export function MonthEntries({ entries }: { entries: Entry[] }) {
  const language = useLanguage();
  const [openId, setOpenId] = useState<string>();

  const months: Array<{ name: string; entries: Entry[] }> = [];
  for (const entry of entries) {
    const name = monthName(entry.date, language);
    if (months.at(-1)?.name === name) months.at(-1)!.entries.push(entry);
    else months.push({ name, entries: [entry] });
  }

  return months.map((month) => (
    <section key={month.name} className="month">
      <h3>{month.name}</h3>
      <ul className="card-list">
        {month.entries.map((entry) => (
          <li key={entry.id} className="entry">
            {entry.date ? (
              <time className="entry-day" dateTime={entry.date}>
                <b>{toDate(entry.date).getDate()}</b>
                {toDate(entry.date).toLocaleDateString(locale(language), { weekday: "short" }).replace(".", "")}
              </time>
            ) : (
              <span />
            )}
            <div className="entry-text">
              <header>
                <h4>
                  <Link to={`/restaurant/${encodeURIComponent(entry.restaurantId)}`}>{entry.restaurantName}</Link>
                </h4>
                <Rating value={entry.rating} />
              </header>
              {entry.content}
              {openId === entry.id && (
                <div className="visit-actions">
                  {entry.actions.map((action) => (
                    <button key={action.label} type="button" onClick={action.onClick} disabled={action.isDisabled}>{action.label}</button>
                  ))}
                </div>
              )}
            </div>
            <button
              type="button"
              className="icon-button"
              aria-expanded={openId === entry.id}
              aria-label={`${tx("Options")}: ${entry.restaurantName}`}
              onClick={() => setOpenId(openId === entry.id ? undefined : entry.id)}
            >
              <Ellipsis size={20} aria-hidden="true" />
            </button>
          </li>
        ))}
      </ul>
    </section>
  ));
}
