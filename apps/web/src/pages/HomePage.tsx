/**
 * @file HomePage.tsx
 * @description Home: the title, the poster with the three things the app does, a search box and
 * the featured vegan places of the city.
 */

import { useEffect, useState, type FormEvent } from "react";
import { ArrowRight, ChevronDown, Search } from "lucide-react";
import { Link, useNavigate } from "react-router-dom";
import { tx, useLanguage } from "../i18n";
import { useDocumentHead } from "../utils/seo";
import { getCuisineIcon } from "../utils/cuisine-icon";
import { getCuisineTags } from "../components/RestaurantDetailPane";
import { CityPickerModal, type SelectedCity } from "../components/CityPickerModal";
import { CuisineGlyph } from "../components/CuisineGlyph";
import { HomePoster } from "../components/HomePoster";
import { Rating } from "../components/Rating";
import "./HomePage.css";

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
import { getApproximateLocation, getCuratedRestaurants } from "../api";
import {
  FEATURED_CITY_HUBS,
  findClosestCityHub,
  type RestaurantCandidate,
} from "@vegan-tools/domain";
import { RECIPES_ENABLED } from "../features";
import { calculateDistanceKm } from "../utils/distance";
import { getChosenCity, setChosenCity } from "../utils/chosenCity";

/** Shown until the location is known, and when it cannot be known. */
const DEFAULT_HUB = FEATURED_CITY_HUBS[0]!;

/** Farther than this, the places are near the city, not in it. */
const CITY_RADIUS_KM = 15;

/** A barcode opens its product; anything else is a restaurant to look for on the map. */
export function homeSearchTarget(query: string): string {
  const digits = query.replace(/\s/g, "");
  return /^\d{8,14}$/.test(digits) ? `/product/${digits}` : `/map?q=${encodeURIComponent(query.trim())}`;
}

export function HomePage() {
  useLanguage();
  const navigate = useNavigate();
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
  const [placesAreInCity, setPlacesAreInCity] = useState(true);
  const [query, setQuery] = useState("");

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
      // Without a name of its own, the city shown is the hub's, so that is where to measure from.
      const center = name || !hub ? { lat: latitude, lng: longitude } : { lat: hub.latitude, lng: hub.longitude };
      const inCity = (places: RestaurantCandidate[]) =>
        places.some((place) => calculateDistanceKm(center, { lat: place.latitude, lng: place.longitude }) <= CITY_RADIUS_KM);
      setPlacesAreInCity(hub ? inCity(hub.restaurants) : true);
      setFeaturedPlaces((hub ?? DEFAULT_HUB).restaurants.filter((r) => r.isFeatured).slice(0, 8));
      setFeaturedElsewhere(hub ? undefined : DEFAULT_HUB.name);

      // Also query live curated endpoint for up-to-date hours / reviews
      getCuratedRestaurants({ latitude, longitude })
        .then((curated) => {
          if (!active || !curated || curated.length === 0) return;
          setFeaturedPlaces(curated.slice(0, 8));
          setFeaturedElsewhere(undefined);
          setPlacesAreInCity(inCity(curated.slice(0, 8)));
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

  const handleSearch = (event: FormEvent) => {
    event.preventDefault();
    if (query.trim().length >= 2) void navigate(homeSearchTarget(query));
  };

  const shownCity = featuredElsewhere ?? userCity;
  const isMyLocation = shownCity === "My location";

  let featuredLabel = `${tx(isMyLocation ? "Featured near" : placesAreInCity ? "Featured in" : "Featured around")} `;
  // Catalan: "a prop d'Olot".
  if (/^[aeiouhàèéíòóú]/i.test(tx(shownCity))) featuredLabel = featuredLabel.replace(/ de $/, " d'");

  return (
    <div className="home page">
      <header className="home-heading">
        <h1>{tx("Everyday vegan life, made easier")}</h1>
        <p>
          {tx(
            RECIPES_ENABLED
              ? "Check ingredients in seconds, discover vegan-friendly restaurants on the map and veganize any recipe with ease."
              : "Scan a product, read a restaurant's menu or find vegan places nearby.",
          )}
        </p>
      </header>

      <HomePoster mapLink={mapLink} />

      <form className="search-field home-search" role="search" onSubmit={handleSearch}>
        <Search size={20} aria-hidden="true" />
        <input
          type="search"
          enterKeyHint="search"
          value={query}
          onChange={(event) => setQuery(event.target.value)}
          placeholder={tx("Restaurant or barcode")}
          aria-label={tx("Restaurant or barcode")}
        />
      </form>

      <section aria-labelledby="featured-places-title">
        <div className="home-section-heading">
          <h2 id="featured-places-title">
            {featuredLabel}
            <button type="button" aria-haspopup="dialog" title={tx("Change city")} onClick={() => setIsCityPickerOpen(true)}>
              {tx(isMyLocation ? "you" : shownCity)}
              <ChevronDown size={20} aria-hidden="true" />
            </button>
          </h2>
          <Link to={mapLink} className="home-see-all">
            {tx("See all on map")}
            <ArrowRight size={18} aria-hidden="true" />
          </Link>
        </div>
        {featuredElsewhere && (
          <p className="home-elsewhere">
            {tx("None in {city} yet.").replace("{city}", tx(userCity))}
          </p>
        )}

        <div className="home-places">
          {featuredPlaces.map((place) => {
            const cuisine = getCuisineTags(place)[0];
            const details = [extractNeighborhood(place.address), cuisine && tx(cuisine.label)].filter(Boolean);
            return (
              <Link key={place.id} to={`/restaurant/${place.id}`} state={{ from: "home" }} className="home-place">
                {place.imageUrl ? (
                  <img src={place.imageUrl} alt="" loading="lazy" />
                ) : (
                  <span className="home-place-drawing"><CuisineGlyph emoji={getCuisineIcon(place)} size={64} /></span>
                )}
                <span className="home-place-name">
                  <h3>{place.name}</h3>
                  {place.rating ? <Rating value={place.rating} /> : null}
                </span>
                <span className="home-place-details">{details.join(" · ")}</span>
              </Link>
            );
          })}
        </div>
      </section>

      {RECIPES_ENABLED && (
        <Link to="/recipes" className="home-more">
          <h2>{tx("Recipes")}</h2>
          <ArrowRight size={22} aria-hidden="true" />
        </Link>
      )}
      <Link to="/resources" className="home-more">
        <h2>{tx("Understand veganism")}</h2>
        <ArrowRight size={22} aria-hidden="true" />
      </Link>

      <CityPickerModal
        isOpen={isCityPickerOpen}
        onClose={() => setIsCityPickerOpen(false)}
        currentCity={userCity}
        onSelectCity={handleSelectCity}
      />
    </div>
  );
}
