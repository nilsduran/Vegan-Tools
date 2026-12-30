import { tx, useLanguage } from "../i18n";
import { findCuisines, type CuisineMatch } from "../utils/cuisine";
import { CuisineGlyph } from "./CuisineGlyph";

/** The cuisines that what is being typed may mean, to filter by one. */
export function CuisineSuggestions({ query, onChoose }: { query: string; onChoose: (match: CuisineMatch) => void }) {
  useLanguage();
  const matches = findCuisines(query, tx);
  if (matches.length === 0) return null;
  return (
    <div className="filter-list" role="group" aria-label={tx("Cuisine")}>
      {matches.map((match) => (
        <button key={match.label} type="button" className="filter-pill" onClick={() => onChoose(match)}>
          <span className="pill-icon" aria-hidden="true"><CuisineGlyph name={match.group} size={20} /></span>
          <span className="pill-label">{tx(match.label)}</span>
        </button>
      ))}
    </div>
  );
}
