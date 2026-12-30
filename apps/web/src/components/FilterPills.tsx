import { useState, type ReactNode } from "react";
import { Filter, RotateCcw } from "lucide-react";
import { tx, useLanguage, type CatalanPhraseKey } from "../i18n";
import { getRestaurantDiet, type RestaurantCandidate } from "@vegan-tools/domain";
import { CUISINE_GROUPS, hasCuisine } from "../utils/cuisine";
import { CuisineGlyph } from "./CuisineGlyph";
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
  ...CUISINE_GROUPS.map((group) => ({
    id: group.id,
    labelKey: group.label,
    icon: <CuisineGlyph name={group.id} size={20} />,
    match: (c: RestaurantCandidate) => hasCuisine(c, group.id),
  })),
];

export const EXTRA_FILTERS = CATEGORY_FILTERS;
export const ALL_FILTERS = [...PRIMARY_FILTERS, ...CATEGORY_FILTERS];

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
      const matchesAnyCuisine = activeCuisines.some((catDef) => catDef.match(restaurant));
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
}

export function FilterPills({
  activeFilters,
  onToggleFilter,
  onClearFilters,
  onExpandChange,
}: FilterPillsProps) {
  const language = useLanguage();
  const [expanded, setExpanded] = useState(false);
  const hasActiveFilters = activeFilters.length > 0;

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
      )}
    </div>
  );
}
