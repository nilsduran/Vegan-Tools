import { useState, type ReactNode } from "react";
import { Filter, RotateCcw } from "lucide-react";
import { tx, useLanguage, type CatalanPhraseKey } from "../i18n";
import { getRestaurantDiet, type RestaurantCandidate } from "@vegan-tools/domain";
import { CUISINE_GROUPS, addCuisine, getGroupWords, hasCuisine, wordFilterId, type CuisineGroup } from "../utils/cuisine";
import { CuisineGlyph } from "./CuisineGlyph";
import { CuisineSuggestions } from "./CuisineSuggestions";
import { RatingLeafMark } from "./Rating";
import { GlutenFreeIcon } from "./GlutenFreeIcon";
import { VeganBadgeIcon, VegetarianBadgeIcon, VeganOptionsBadgeIcon, RestaurantBadgeIcon } from "./DietIcons";

export interface FilterDefinition {
  id: string;
  labelKey: CatalanPhraseKey;
  icon: ReactNode;
  match: (candidate: RestaurantCandidate) => boolean;
}

export const DIET_FILTER_IDS = new Set(["vegan", "vegetarian", "vegan_options"]);
export const FLAG_FILTER_IDS = new Set(["leaves_4plus", "open_now"]);
export const PRICE_FILTER_IDS = new Set(["price_budget", "price_moderate", "price_gourmet"]);

export const PRIMARY_FILTERS: FilterDefinition[] = [
  {
    id: "leaves_4plus",
    labelKey: "4+ leaves",
    icon: null,
    match: (c) => Boolean(c.rating !== undefined && c.rating >= 4),
  },
  {
    id: "vegan",
    labelKey: "Vegan",
    icon: <VeganBadgeIcon size={17} />,
    // The same reading as the label and the pin: a name is not proof.
    match: (c) => getRestaurantDiet(c) === "all_vegan",
  },
  {
    id: "vegetarian",
    labelKey: "Vegetarian",
    icon: <VegetarianBadgeIcon size={17} />,
    match: (c) => {
      const name = c.name.toLowerCase();
      if (c.isVegetarian === false) return false;
      return Boolean(
        c.isVegetarian ||
          c.tags?.includes("vegetarian") ||
          c.cuisine?.toLowerCase().includes("vegetarian") ||
          name.includes("vegetari") ||
          name.includes("veggie") ||
          name.includes("vegetariano") ||
          name.includes("vegetariana"),
      );
    },
  },
];

export const CATEGORY_FILTERS: FilterDefinition[] = [
  {
    id: "vegan_options",
    labelKey: "Veg-friendly",
    icon: <VeganOptionsBadgeIcon size={15} />,
    match: (c) => {
      const name = c.name.toLowerCase();
      const tags = c.tags ?? [];
      const cuisine = (c.cuisine ?? "").toLowerCase();
      return Boolean(
        getRestaurantDiet(c) ||
          tags.some((t) => t.includes("vegan") || t.includes("vegetarian") || t.includes("plant")) ||
          cuisine.includes("vegan") ||
          cuisine.includes("vegetarian") ||
          name.includes("vegan") ||
          name.includes("vegà") ||
          name.includes("vegano") ||
          name.includes("vegetari") ||
          name.includes("healthy") ||
          name.includes("organic"),
      );
    },
  },
  {
    id: "restaurant",
    labelKey: "Restaurant",
    icon: <RestaurantBadgeIcon size={15} />,
    match: (c) => {
      const name = c.name.toLowerCase();
      const tags = c.tags ?? [];
      const cuisine = (c.cuisine ?? "").toLowerCase();
      return Boolean(
        tags.includes("restaurant") ||
          cuisine.includes("restaurant") ||
          name.includes("restaurant") ||
          name.includes("restaurante") ||
          name.includes("bistrot") ||
          name.includes("bistro") ||
          name.includes("taverna") ||
          name.includes("trattoria") ||
          name.includes("brasserie") ||
          name.includes("cantina"),
      );
    },
  },
  {
    id: "price_budget",
    labelKey: "€ Budget",
    icon: null,
    match: (c) => {
      const p = (c.price || "").trim();
      return (
        p === "€" ||
        p === "1" ||
        (p.includes("€") && !p.includes("€€")) ||
        (c.tags ?? []).includes("budget") ||
        (c.tags ?? []).includes("cheap")
      );
    },
  },
  {
    id: "price_moderate",
    labelKey: "€€ Moderate",
    icon: null,
    match: (c) => {
      const p = (c.price || "").trim();
      return p === "€€" || p === "2" || (p.includes("€€") && !p.includes("€€€"));
    },
  },
  {
    id: "price_gourmet",
    labelKey: "€€€ Steep",
    icon: null,
    match: (c) => {
      const p = (c.price || "").trim();
      return (
        p === "€€€" ||
        p === "€€€€" ||
        p === "3" ||
        p === "4" ||
        (c.tags ?? []).includes("fine_dining") ||
        (c.tags ?? []).includes("gourmet")
      );
    },
  },
  {
    id: "gluten_free",
    labelKey: "Gluten-free",
    icon: <GlutenFreeIcon size={16} />,
    match: (c) => {
      const name = c.name.toLowerCase();
      return Boolean(
        c.tags?.includes("gluten_free") ||
          name.includes("gluten") ||
          name.includes("celiac") ||
          name.includes("celíac") ||
          name.includes("sense gluten") ||
          name.includes("sin gluten"),
      );
    },
  },
  {
    id: "halal",
    labelKey: "Halal",
    icon: "حلال",
    match: (c) => Boolean(c.tags?.includes("halal") || c.name.toLowerCase().includes("halal")),
  },
];

export const CUISINE_FILTERS: FilterDefinition[] = CUISINE_GROUPS.map((group) => ({
  id: group.id,
  labelKey: group.label,
  icon: <CuisineGlyph name={group.id} size={20} />,
  match: (c: RestaurantCandidate) => hasCuisine(c, group.id),
}));

export const EXTRA_FILTERS = CATEGORY_FILTERS;
export const ALL_FILTERS = [...PRIMARY_FILTERS, ...CATEGORY_FILTERS, ...CUISINE_FILTERS];

/** A chosen group matches by its chosen words; with none chosen, by the whole group. */
function matchesCuisine(place: RestaurantCandidate, def: FilterDefinition, activeFilterIds: string[]): boolean {
  const group = CUISINE_GROUPS.find((g) => g.id === def.id);
  if (!group) return def.match(place);
  const chosen = activeFilterIds.filter((id) => id.startsWith(`${group.id}:`));
  if (chosen.length === 0) return def.match(place);
  return getGroupWords(place, group.id).some((word) => chosen.includes(wordFilterId(group.id, word)));
}

/**
 * Filter restaurants according to user-selected filter pills across 4 dimensions:
 * 1. Diet (100% vegan, vegetarian, vegan options): evaluated with OR within the diet group.
 * 2. Quality/Status flags (4+ leaves, open now): evaluated with AND (must satisfy all active flags).
 * 3. Price level (€, €€, €€€): evaluated with OR within price filters.
 * 4. Cuisine/Establishment categories (restaurant, cafe, italian, etc.): evaluated with OR within cuisines.
 * Across dimensions, all active dimensions must be satisfied (AND across groups).
 */
export function filterRestaurants(
  candidates: RestaurantCandidate[],
  activeFilterIds: string[],
): RestaurantCandidate[] {
  if (activeFilterIds.length === 0) return candidates;

  const activeDefs = ALL_FILTERS.filter((f) => activeFilterIds.includes(f.id));
  const activeDiets = activeDefs.filter((f) => DIET_FILTER_IDS.has(f.id));
  const activeFlags = activeDefs.filter((f) => FLAG_FILTER_IDS.has(f.id));
  const activePrices = activeDefs.filter((f) => PRICE_FILTER_IDS.has(f.id));
  const activeCuisines = activeDefs.filter(
    (f) =>
      !DIET_FILTER_IDS.has(f.id) &&
      !FLAG_FILTER_IDS.has(f.id) &&
      !PRICE_FILTER_IDS.has(f.id),
  );

  return candidates.filter((restaurant) => {
    // 1. Diet constraint: If any diet filter is selected, at least one must match (OR)
    if (activeDiets.length > 0) {
      const matchesAnyDiet = activeDiets.some((dietDef) => dietDef.match(restaurant));
      if (!matchesAnyDiet) return false;
    }

    // 2. Flags constraint: All active flags (4+ leaves, open now) must be satisfied (AND)
    if (activeFlags.length > 0) {
      const matchesAllFlags = activeFlags.every((flagDef) => flagDef.match(restaurant));
      if (!matchesAllFlags) return false;
    }

    // 3. Price constraint: If any price filter is active, at least one must match (OR)
    if (activePrices.length > 0) {
      const matchesAnyPrice = activePrices.some((priceDef) => priceDef.match(restaurant));
      if (!matchesAnyPrice) return false;
    }

    // 4. Cuisine constraint: If any cuisine filter is active, at least one must match (OR)
    if (activeCuisines.length > 0) {
      const matchesAnyCuisine = activeCuisines.some((catDef) => matchesCuisine(restaurant, catDef, activeFilterIds));
      if (!matchesAnyCuisine) return false;
    }

    return true;
  });
}

interface FilterPillsProps {
  activeFilters: string[];
  onToggleFilter: (filterId: string) => void;
  onClearFilters: () => void;
  onExpandChange?: (expanded: boolean) => void;
  /** The places in the zone, to offer only the cuisines it has. */
  places?: RestaurantCandidate[];
}

export function FilterPills({
  activeFilters,
  onToggleFilter,
  onClearFilters,
  onExpandChange,
  places,
}: FilterPillsProps) {
  const language = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const [cuisineQuery, setCuisineQuery] = useState("");
  const hasActiveFilters = activeFilters.length > 0;

  // Only the cuisines of the zone, the commonest first; a chosen one never disappears.
  const count = (id: CuisineGroup["id"]) => places?.filter((place) => hasCuisine(place, id)).length ?? 0;
  const groups = CUISINE_GROUPS.map((group) => ({ group, places: count(group.id) }))
    .filter((g) => !places || g.places > 0 || activeFilters.includes(g.group.id))
    .sort((a, b) => b.places - a.places);
  const chosenWords = CUISINE_GROUPS.filter((group) => activeFilters.includes(group.id)).flatMap((group) => {
    const words = new Set((places ?? []).flatMap((place) => getGroupWords(place, group.id)));
    for (const id of activeFilters) if (id.startsWith(`${group.id}:`)) words.add(id.slice(group.id.length + 1) as CatalanPhraseKey);
    const chosen = activeFilters.some((id) => id.startsWith(`${group.id}:`));
    // The name of a group is not one of its words.
    const names = [group.id, ...(group.includes ?? [])].map((id) => CUISINE_GROUPS.find((g) => g.id === id)?.label);
    const concrete = [...words].filter((word) => !names.includes(word));
    return concrete.length > 0 && (words.size > 1 || chosen) ? [{ group, words: concrete }] : [];
  });

  /** Leaving a group forgets its words. */
  const toggleGroup = (id: CuisineGroup["id"]) => {
    if (activeFilters.includes(id)) activeFilters.filter((f) => f.startsWith(`${id}:`)).forEach(onToggleFilter);
    onToggleFilter(id);
  };

  return (
    <div className="filter-pills-container" role="group" aria-label={tx("Filter by cuisine or feature")}>
      <div className="filter-pills-scroll">
        {PRIMARY_FILTERS.map((f) => {
          const isActive = activeFilters.includes(f.id);
          if (f.id === "leaves_4plus") {
            return (
              <button
                key={f.id}
                type="button"
                className={`filter-pill leaves-pill ${isActive ? "active" : ""}`}
                aria-pressed={isActive}
                aria-label={tx("4+ leaves")}
                title={tx("4+ leaves")}
                onClick={() => onToggleFilter(f.id)}
              >
                <span className="leaves-group" aria-hidden="true"> 4+ <RatingLeafMark /></span>
              </button>
            );
          }
          return (
            <button
              key={f.id}
              type="button"
              className={`filter-pill pill-${f.id.replace(/_/g, "-")} ${isActive ? "active" : ""}`}
              aria-pressed={isActive}
              onClick={() => onToggleFilter(f.id)}
            >
              <span className="pill-icon" aria-hidden="true">
                  {f.icon}
                </span>
              <span className="pill-label">{tx(f.labelKey)}</span>
            </button>
          );
        })}

        <button
          type="button"
          className={`filter-pill expand-pill funnel-pill ${expanded ? "expanded" : ""} ${
            hasActiveFilters ? "has-active" : ""
          }`}
          onClick={() => {
            const next = !expanded;
            setExpanded(next);
            onExpandChange?.(next);
          }}
          aria-expanded={expanded}
          aria-label={tx("Filters")}
          title={tx("Filters")}
        >
          <Filter className="pill-funnel-icon" aria-hidden="true" />
        </button>
      </div>

      {expanded && (
        <div className="filter-pills-extra" role="region" aria-label={tx("Filters")}>
          <button
            type="button"
            className="filter-pill reset-filter-btn"
            disabled={!hasActiveFilters}
            onClick={() => {
              if (hasActiveFilters) {
                onClearFilters();
              }
            }}
            aria-label={tx("Reset filters")}
            title={tx("Reset filters")}
          >
            <RotateCcw size={14} aria-hidden="true" />
            <span>{tx("Reset filters")}</span>
          </button>
            <div className="filter-section" role="group" aria-label={tx("Cuisine")}>
              <p>{tx("Cuisine")}</p>
              <input
                type="text"
                className="filter-search"
                value={cuisineQuery}
                onChange={(event) => setCuisineQuery(event.target.value)}
                placeholder={tx("Thai, Indian, falafel…")}
                aria-label={tx("Search for a cuisine")}
                autoComplete="off"
              />
              <CuisineSuggestions
                query={cuisineQuery}
                onChoose={(match) => {
                  const next = addCuisine(activeFilters, match);
                  [...activeFilters.filter((id) => !next.includes(id)), ...next.filter((id) => !activeFilters.includes(id))].forEach(onToggleFilter);
                  setCuisineQuery("");
                }}
              />
              {chosenWords.map(({ group, words }) => (
                <div key={group.id} className="filter-words" role="group" aria-label={tx(group.label)}>
                  <CuisineGlyph name={group.id} size={24} />
                  {words.map((word) => {
                    const id = wordFilterId(group.id, word);
                    const isActive = activeFilters.includes(id);
                    return (
                      <button key={id} type="button" className={`filter-word ${isActive ? "active" : ""}`} aria-pressed={isActive} onClick={() => onToggleFilter(id)}>
                        {tx(word)}
                      </button>
                    );
                  })}
                </div>
              ))}
              <div className="filter-list">
                {groups.map(({ group, places: found }) => {
                  const isActive = activeFilters.includes(group.id);
                  return (
                    <button key={group.id} type="button" className={`filter-pill ${isActive ? "active" : ""}`} aria-pressed={isActive} onClick={() => toggleGroup(group.id)}>
                      <span className="pill-icon" aria-hidden="true"><CuisineGlyph name={group.id} size={20} /></span>
                      <span className="pill-label">{tx(group.label)}</span>
                      {places && <span className="pill-count" aria-hidden="true">{found}</span>}
                    </button>
                  );
                })}
              </div>
            </div>
          <div className="filter-list">
          {CATEGORY_FILTERS.map((f) => {
            const isActive = activeFilters.includes(f.id);
            return (
              <button
                key={f.id}
                type="button"
                className={`filter-pill pill-${f.id.replace(/_/g, "-")} ${isActive ? "active" : ""}`}
                aria-pressed={isActive}
                onClick={() => onToggleFilter(f.id)}
              >
                {f.icon && <span className="pill-icon" aria-hidden="true">
                  {f.icon}
                </span>}
                <span className="pill-label">{tx(f.labelKey)}</span>
              </button>
            );
          })}
          </div>
        </div>
      )}
    </div>
  );
}
