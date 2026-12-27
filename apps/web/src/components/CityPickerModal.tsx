/**
 * @file CityPickerModal.tsx
 * @description To choose the city of the home page: one with featured places, any other by its name,
 * or where the person is.
 */

import { useState, useEffect, useRef } from "react";
import { Check, Crosshair, LoaderCircle, Search, X } from "lucide-react";
import { FEATURED_CITY_HUBS, type FeaturedCityHub } from "@vegan-tools/domain";
import { tx } from "../i18n";
import { useDialog } from "../utils/dialog";
import "./CityPickerModal.css";

export interface SelectedCity {
  name: string;
  latitude: number;
  longitude: number;
  hubId?: string;
}

interface CityPickerModalProps {
  isOpen: boolean;
  onClose: () => void;
  currentCity: string;
  /** Without a city, the app goes back to detecting the location. */
  onSelectCity: (city: SelectedCity | undefined) => void;
}

interface GeocodedCity {
  name: string;
  displayName: string;
  latitude: number;
  longitude: number;
}

/** The country only when it is another one: «Vic», «Marseille, France». */
function cityLabel(name: string, country = ""): string {
  const isHere = /^(spain|españa|espanya)$/i.test(country.trim());
  return country.trim() && !isHere ? `${name.trim()}, ${country.trim()}` : name.trim();
}

export function CityPickerModal({
  isOpen,
  onClose,
  currentCity,
  onSelectCity,
}: CityPickerModalProps) {
  const [searchQuery, setSearchQuery] = useState("");
  const [remoteCities, setRemoteCities] = useState<GeocodedCity[]>([]);
  const [searching, setSearching] = useState(false);
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (!isOpen) {
      setSearchQuery("");
      setRemoteCities([]);
      setSearching(false);
    }
  }, [isOpen]);

  useEffect(() => {
    const q = searchQuery.trim();
    if (debounceRef.current) clearTimeout(debounceRef.current);

    if (q.length < 2) {
      setRemoteCities([]);
      setSearching(false);
      return;
    }

    setSearching(true);
    debounceRef.current = setTimeout(async () => {
      try {
        const url = `https://photon.komoot.io/api/?q=${encodeURIComponent(
          q,
        )}&osm_tag=place:city&osm_tag=place:town&limit=6`;
        const res = await fetch(url);
        if (!res.ok) throw new Error("Network error");
        const data = (await res.json()) as {
          features?: Array<{
            geometry: { coordinates: [number, number] };
            properties: {
              name?: string;
              city?: string;
              state?: string;
              country?: string;
              type?: string;
              osm_value?: string;
            };
          }>;
        };

        const parsed: GeocodedCity[] = (data.features || [])
          .filter((f) => {
            const cityName = f.properties.city || f.properties.name;
            const placeType = f.properties.type || f.properties.osm_value;
            return (
              Boolean(cityName) &&
              (placeType === "city" ||
                placeType === "town" ||
                placeType === "administrative" ||
                placeType === "municipality")
            );
          })
          .map((f) => {
            const cityName = f.properties.city || f.properties.name || "";
            const [lng, lat] = f.geometry.coordinates;
            const displayName = cityLabel(cityName, f.properties.country);
            return {
              name: cityName,
              displayName,
              latitude: lat,
              longitude: lng,
            };
          });

        // Deduplicate by displayName
        const seen = new Set<string>();
        const unique = parsed.filter((c) => {
          if (seen.has(c.displayName.toLowerCase())) return false;
          seen.add(c.displayName.toLowerCase());
          return true;
        });

        setRemoteCities(unique);
      } catch {
        setRemoteCities([]);
      } finally {
        setSearching(false);
      }
    }, 320);

    return () => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
    };
  }, [searchQuery]);

  const dialogRef = useDialog(isOpen, onClose);

  if (!isOpen) return null;

  const normalizedCurrent = currentCity.trim().toLowerCase();

  // Curated hubs matching the current search query
  const matchingHubs = FEATURED_CITY_HUBS.filter((hub) =>
    hub.name.toLowerCase().includes(searchQuery.trim().toLowerCase()),
  );

  const handleSelectHub = (hub: FeaturedCityHub) => {
    onSelectCity({
      name: hub.name,
      latitude: hub.latitude,
      longitude: hub.longitude,
      hubId: hub.id,
    });
    onClose();
  };

  const handleSelectGeocoded = (city: GeocodedCity) => {
    // If it matches an existing featured hub, use the hub ID
    const matchedHub = FEATURED_CITY_HUBS.find(
      (h) => h.name.toLowerCase() === city.name.toLowerCase(),
    );
    onSelectCity({
      name: city.name,
      latitude: city.latitude,
      longitude: city.longitude,
      hubId: matchedHub?.id,
    });
    onClose();
  };

  const isSearching = searchQuery.trim().length >= 2;

  return (
    <div className="sheet-backdrop" onClick={onClose} ref={dialogRef} tabIndex={-1} role="dialog" aria-modal="true" aria-labelledby="city-picker-title">
      <div className="sheet city-sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <h2 id="city-picker-title">{tx("Which city?")}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <div className="sheet-body">
          <div className="search-field">
            <Search size={20} aria-hidden="true" />
            <input
              type="search"
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              placeholder={tx("Search for a city")}
              aria-label={tx("Search for a city")}
            />
            {searching && <LoaderCircle size={20} className="spin" aria-hidden="true" />}
          </div>
          <button
            type="button"
            className="secondary-button city-near-me"
            onClick={() => {
              onSelectCity(undefined);
              onClose();
            }}
          >
            <Crosshair size={20} aria-hidden="true" />
            <span>{tx("Near me")}</span>
          </button>

          {matchingHubs.length > 0 && (
            <>
              <h3>{tx("With featured places")}</h3>
              <ul className="card-list card-rows">
                {matchingHubs.map((hub) => {
                  const isCurrent = hub.name.toLowerCase() === normalizedCurrent;
                  return (
                    <li key={hub.id}>
                      <button type="button" aria-current={isCurrent || undefined} onClick={() => handleSelectHub(hub)}>
                        <span>{tx(hub.name)}</span>
                        {isCurrent && <Check size={21} strokeWidth={3} aria-hidden="true" />}
                      </button>
                    </li>
                  );
                })}
              </ul>
            </>
          )}

          {isSearching && remoteCities.length > 0 && (
            <>
              <h3>{tx("Other cities")}</h3>
              <ul className="card-list card-rows">
                {remoteCities.map((city) => (
                  <li key={`${city.displayName}-${city.latitude}`}>
                    <button type="button" onClick={() => handleSelectGeocoded(city)}>
                      <span>{city.displayName}</span>
                    </button>
                  </li>
                ))}
              </ul>
            </>
          )}
          {isSearching && !searching && remoteCities.length === 0 && matchingHubs.length === 0 && (
            <p className="city-none" role="status">{tx("No cities found")}</p>
          )}
        </div>
      </div>
    </div>
  );
}
