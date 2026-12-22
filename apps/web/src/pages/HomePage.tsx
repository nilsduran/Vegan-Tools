/**
 * @file HomePage.tsx
 * @description Main dashboard for Vegan Tools with a clean, unified single-column layout:
 * - Contextual greeting banner with automatic city detection.
 * - Primary quick action buttons (Scanner and Map).
 * - Featured 100% vegan dining spots carousel/grid.
 * - Culinary recipe veganization spotlight.
 */

import { useState, useEffect } from "react";
import {
  ArrowRight,
  ChevronDown,
  CookingPot,
  Heart,
  MapPin,
  ScanBarcode,
  Utensils,
} from "lucide-react";
import { Link } from "react-router-dom";
import { tx } from "../i18n";
import { useDocumentHead } from "../utils/seo";
import { getCuisineIcon } from "../utils/cuisine-icon";
import { getCuisineTags } from "../components/RestaurantDetailPane";
import { CityPickerModal, type SelectedCity } from "../components/CityPickerModal";

export function extractNeighborhood(address?: string): string {
  if (!address) return "";
  const knownNeighborhoods = [
    "Gràcia", "Poblenou", "El Born", "Born", "Gòtic", "Barri Gòtic", "El Raval", "Raval",
    "Eixample", "L'Eixample", "Les Corts", "Sants", "Sarrià", "Sant Antoni",
    "Poble-sec", "Poble Sec", "Sant Martí", "Sant Andreu", "Horta", "Guinardó",
    "Ciutat Vella", "Barceloneta", "La Barceloneta", "Sagrada Família", "Vila de Gràcia",
    "Soho", "Camden", "Shoreditch", "Brixton", "Hackney", "Islington", "Kensington",
    "Kreuzberg", "Neukölln", "Friedrichshain", "Mitte", "Prenzlauer Berg",
    "Le Marais", "Montmartre", "Bastille", "Belleville",
    "Brooklyn", "Williamsburg", "Manhattan", "East Village", "Greenwich Village",
    "Barri Vell", "Eixample Sud", "Mercadal"
  ];

  for (const n of knownNeighborhoods) {
    const regex = new RegExp(`\\b${n}\\b`, "i");
    if (regex.test(address)) {
      return n;
    }
  }

  const parts = address.split(",").map((s) => s.trim()).filter(Boolean);
  for (let i = 1; i < parts.length; i++) {
    // "08511 Tavertet" names the town: drop the postcode, keep the town.
    const part = parts[i]?.replace(/^\d{4,5}\s*/, "");
    if (!part) continue;
    if (/^\d+$/.test(part)) continue;
    const lower = part.toLowerCase();
    if (
      lower.includes("barcelona") ||
      lower.includes("london") ||
      lower.includes("berlin") ||
      lower.includes("paris") ||
      lower.includes("girona") ||
      lower.includes("new york") ||
      lower.includes("spain") ||
      lower.includes("espanya") ||
      lower.includes("españa")
    ) {
      continue;
    }
    return part;
  }

  return parts[0] || address || "";
}
import {
  getApproximateLocation,
  getCuratedRestaurants,
  getRecentRestaurantMenus,
  type CachedRestaurantMenu,
} from "../api";
import {
  FEATURED_CITY_HUBS,
  findClosestCityHub,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import { RECIPES_ENABLED } from "../features";
import { getChosenCity, setChosenCity } from "../utils/chosenCity";

/** Shown until the location is known, and when it cannot be known. */
const DEFAULT_HUB = FEATURED_CITY_HUBS[0]!;

export function HomePage() {
  useDocumentHead({
    path: "/",
    type: "website",
  });

  // The city picked on this device wins; otherwise the location is detected.
  const [pickedCity, setPickedCity] = useState<SelectedCity | undefined>(getChosenCity);
  const [userCity, setUserCity] = useState<string>(pickedCity?.name ?? DEFAULT_HUB.name);
  const [isCityPickerOpen, setIsCityPickerOpen] = useState(false);
  // Only for a picked city: the map detects the location on its own.
  const mapLink = pickedCity ? `/map?near=${pickedCity.latitude},${pickedCity.longitude}` : "/map";
  const [featuredPlaces, setFeaturedPlaces] = useState<RestaurantCandidate[]>(
    DEFAULT_HUB.restaurants.slice(0, 8),
  );
  // Set when there is nothing featured near the person, so the list says which city it is from.
  const [featuredElsewhere, setFeaturedElsewhere] = useState<string>();
  const [recentMenus, setRecentMenus] = useState<CachedRestaurantMenu[]>([]);

  const handleSelectCity = (city: SelectedCity | undefined) => {
    setChosenCity(city);
    setPickedCity(city);
  };

  useEffect(() => {
    let active = true;

    const showCity = (latitude: number, longitude: number, name?: string) => {
      if (!active) return;
      const hub = findClosestCityHub(latitude, longitude);
      setUserCity(name ?? hub?.name ?? "My location");
      setFeaturedPlaces((hub ?? DEFAULT_HUB).restaurants.filter((r) => r.isFeatured).slice(0, 8));
      setFeaturedElsewhere(hub ? undefined : DEFAULT_HUB.name);

      // Also query live curated endpoint for up-to-date hours / reviews
      getCuratedRestaurants({ latitude, longitude })
        .then((curated) => {
          if (!active || !curated || curated.length === 0) return;
          setFeaturedPlaces(curated.slice(0, 8));
          setFeaturedElsewhere(undefined);
        })
        .catch(() => {});
    };

    const showApproximateCity = () => {
      getApproximateLocation()
        .then((loc) =>
          showCity(
            loc.latitude,
            loc.longitude,
            findClosestCityHub(loc.latitude, loc.longitude) ? undefined : loc.city,
          ),
        )
        .catch(() => showCity(DEFAULT_HUB.latitude, DEFAULT_HUB.longitude));
    };

    // Try browser geolocation if available with quick timeout, else fall back to IP
    if (pickedCity) {
      showCity(pickedCity.latitude, pickedCity.longitude, pickedCity.name);
    } else if (typeof navigator !== "undefined" && typeof navigator.geolocation?.getCurrentPosition === "function") {
      navigator.geolocation.getCurrentPosition(
        (pos) => showCity(pos.coords.latitude, pos.coords.longitude),
        showApproximateCity,
        { timeout: 3000, maximumAge: 300000 },
      );
    } else {
      showApproximateCity();
    }

    return () => {
      active = false;
    };
  }, [pickedCity]);

  useEffect(() => {
    let active = true;
    getRecentRestaurantMenus()
      .then((recent) => {
        if (!active) return;
        setRecentMenus(recent.slice(0, 4));
      })
      .catch(() => {});

    return () => {
      active = false;
    };
  }, []);

  return (
    <div className="home-dashboard-layout">
      {/* =========================================================================
          MAIN COLUMN (Left on desktop, full-width on mobile)
          ========================================================================= */}
      <div className="home-main-col">
        {/* Contextual Greeting Banner */}
        <header className="home-greeting-banner">
          <div className="home-greeting-title-wrap">
            <h1 className="home-greeting-title">
              {tx("What do you want to eat today?")}
            </h1>
            <button
              type="button"
              className="home-location-badge home-location-btn"
              onClick={() => setIsCityPickerOpen(true)}
              title={tx("Change city")}
              aria-label={`${tx("Change city")}: ${tx(userCity)}`}
            >
              <MapPin size={15} aria-hidden="true" />
              <span>{tx(userCity)}</span>
              <ChevronDown size={14} aria-hidden="true" style={{ opacity: 0.7 }} />
            </button>
          </div>
          <p className="home-greeting-subtitle">
            {tx(
              RECIPES_ENABLED
                ? "Check ingredients in seconds, discover vegan-friendly restaurants on the map and veganize any recipe with ease."
                : "Check ingredients in seconds and find out what you can order at any restaurant.",
            )}
          </p>
        </header>

        {/* Hero Quick Actions */}
        <section
          className="home-hero-actions-grid"
          aria-label={tx("Primary actions")}
        >
          {/* Scanner Touch-First Button */}
          <Link to="/scanner" className="home-hero-btn home-hero-btn-scanner">
            <div className="home-hero-btn-content">
              <span className="home-hero-btn-label">
                <span className="mobile-only">{tx("Scan product")}</span>
                <span className="desktop-only">
                  {tx("Scan label or barcode")}
                </span>
              </span>
            </div>
            <div className="home-hero-btn-icon-wrap" aria-hidden="true">
              <ScanBarcode size={32} />
            </div>
          </Link>

          {/* Map Touch-First Button */}
          <Link to={mapLink} className="home-hero-btn home-hero-btn-map">
            <div className="home-hero-btn-content">
              <span className="home-hero-btn-label">
                <span className="mobile-only">{tx("Find restaurants")}</span>
                <span className="desktop-only">
                  {tx("Explore restaurants on map")}
                </span>
              </span>
            </div>
            <div className="home-hero-btn-icon-wrap" aria-hidden="true">
              <MapPin size={32} />
            </div>
          </Link>
        </section>

        {/* Featured Vegan Places (Horizontal Scroll on Mobile, 4-col Grid on Desktop) */}
        <section className="home-section" aria-labelledby="featured-places-title">
          <div className="home-section-header">
            <div className="home-section-title-wrap">
              <h2 id="featured-places-title" className="home-section-title">
                {featuredElsewhere ? `${tx("Featured in")} ${tx(featuredElsewhere)}` : tx("Featured")}
              </h2>
            </div>
            <Link to={mapLink} className="home-section-link">
              <span>{tx("See all on map")}</span>
              <ArrowRight size={15} aria-hidden="true" />
            </Link>
          </div>

          <div className="home-featured-scroll-container">
            {featuredPlaces.map((place) => {
              const cuisineTags = getCuisineTags(place);
              const primaryCuisine = cuisineTags[0];
              const neighborhood = extractNeighborhood(place.address);

              return (
                <Link
                  key={place.id}
                  to={`/restaurant/${place.id}`}
                  state={{ from: "home" }}
                  className="home-place-card"
                >
                  <div className="home-place-cover">
                    {place.imageUrl ? (
                      <img
                        src={place.imageUrl}
                        alt={place.name}
                        className="home-place-img"
                        loading="lazy"
                      />
                    ) : (
                      <div className="home-place-cover-placeholder" aria-hidden="true">
                        <span>{getCuisineIcon(place)}</span>
                      </div>
                    )}
                    {place.rating ? (
                      <span className="home-place-rating-badge">
                        <span>★</span>
                        <span>{place.rating.toFixed(1)}</span>
                      </span>
                    ) : null}
                  </div>
                  <div className="home-place-content">
                    <h3 className="home-place-name">{place.name}</h3>
                    <p className="home-place-address">{neighborhood}</p>
                    <div className="home-place-footer">
                      {primaryCuisine && (
                        <span className="home-badge-cuisine">
                          <span className="home-badge-icon" aria-hidden="true">{primaryCuisine.icon}</span>
                          <span>{tx(primaryCuisine.label)}</span>
                        </span>
                      )}
                    </div>
                  </div>
                </Link>
              );
            })}
          </div>
        </section>

        {/* Recipes Quick Card */}
        {RECIPES_ENABLED && (
        <section className="home-section">
          <Link to="/recipes" className="home-recipe-card">
            <div className="home-recipe-card-icon-wrap" aria-hidden="true">
              <CookingPot size={28} />
            </div>
            <div className="home-recipe-card-text">
              <h2 className="home-recipe-card-title">
                {tx("Recipes")}
              </h2>
              <p className="home-recipe-card-desc">
                {tx(
                  "Paste any traditional recipe to get plant-based substitutions and tips instantly.",
                )}
              </p>
            </div>
            <div className="home-recipe-card-arrow" aria-hidden="true">
              <ArrowRight size={20} />
            </div>
          </Link>
        </section>
        )}

        {/* Resources & Ethics Quick Card */}
        <section className="home-section">
          <Link to="/resources" className="home-recipe-card home-resources-card">
            <div className="home-recipe-card-icon-wrap home-resources-card-icon-wrap" aria-hidden="true">
              <Heart size={28} />
            </div>
            <div className="home-recipe-card-text">
              <h2 className="home-recipe-card-title">
                {tx("Understand veganism")}
              </h2>
              <p className="home-recipe-card-desc">
                {tx(
                  "History from ancient origins to modern thinkers, debates, essential books, and documentaries.",
                )}
              </p>
            </div>
            <div className="home-recipe-card-arrow home-resources-card-arrow" aria-hidden="true">
              <ArrowRight size={20} />
            </div>
          </Link>
        </section>

        {/* Recent Community Activity Feed */}
        {recentMenus.length > 0 && (
          <section className="home-section home-recent-activity-section">
            <div className="home-section-header">
              <div className="home-section-title-wrap">
                <Utensils size={18} className="home-icon-utensils" aria-hidden="true" />
                <h2 className="home-section-title">
                  {tx("Recent community activity")}
                </h2>
              </div>
            </div>
            <div className="home-recent-activity-grid">
              {recentMenus.map((item) => (
                <Link
                  key={item.restaurant.id}
                  to={`/map?q=${encodeURIComponent(item.restaurant.name)}`}
                  className="home-recent-activity-card"
                >
                  <strong className="home-recent-activity-name">
                    {item.restaurant.name}
                  </strong>
                  <span className="home-recent-activity-addr">
                    {item.restaurant.address.split(",")[0]}
                  </span>
                </Link>
              ))}
            </div>
          </section>
        )}
      </div>

      <CityPickerModal
        isOpen={isCityPickerOpen}
        onClose={() => setIsCityPickerOpen(false)}
        currentCity={userCity}
        onSelectCity={handleSelectCity}
      />
    </div>
  );
}
