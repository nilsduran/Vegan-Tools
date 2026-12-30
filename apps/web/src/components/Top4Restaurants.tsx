/** The four places the person would send anyone to. */

import { useEffect, useRef, useState } from "react";
import { Link } from "react-router-dom";
import { LoaderCircle, Plus, Search, X } from "lucide-react";
import { FEATURED_RESTAURANTS, shortAddress, type RestaurantCandidate } from "@vegan-tools/domain";
import { getDiaryLogs, useUserTop4 } from "../utils/diary";
import {
  getCachedRestaurant,
  getCachedRestaurantsMap,
  saveCachedRestaurant,
  saveCachedRestaurants,
  UNKNOWN_PLACE_MAP_URL,
} from "../utils/restaurantCache";
import { searchRestaurants } from "../api";
import { useAuth } from "../auth";
import { tx } from "../i18n";
import { getCuisineIcon } from "../utils/cuisine";
import { CuisineGlyph } from "./CuisineGlyph";
import type { GlyphName } from "../utils/cuisine-glyph";

export function Top4Restaurants() {
  const { user, token } = useAuth();
  const { top4, updateTop4 } = useUserTop4(user?.id, token || undefined);
  const [isEditing, setIsEditing] = useState(false);
  const [searchQuery, setSearchQuery] = useState("");
  const [remoteCandidates, setRemoteCandidates] = useState<RestaurantCandidate[]>([]);
  const [isSearching, setIsSearching] = useState(false);
  const searchRef = useRef<HTMLInputElement>(null);
  const doneRef = useRef<HTMLButtonElement>(null);
  const seenRef = useRef(new Map<string, RestaurantCandidate>());
  const [brokenPhotos, setBrokenPhotos] = useState<string[]>([]);

  // Gather all known restaurants (cached + curated + any logged in diary for this user)
  const diaryLogs = getDiaryLogs(user?.id);
  const cachedMap = getCachedRestaurantsMap();
  const allCandidates: RestaurantCandidate[] = [
    ...Object.values(cachedMap),
    ...FEATURED_RESTAURANTS,
  ];

  // Add any diary places not already in allCandidates
  for (const log of diaryLogs) {
    if (!allCandidates.some((c) => c.id === log.restaurantId)) {
      allCandidates.push({
        id: log.restaurantId,
        name: log.restaurantName,
        address: log.restaurantAddress || "",
        latitude: 41.3879,
        longitude: 2.1699,
        mapUrl: UNKNOWN_PLACE_MAP_URL,
        provider: "curated",
        cuisine: log.cuisine,
        imageUrl: log.restaurantImage,
      });
    }
  }

  // Find candidate by id
  const getPlace = (id: string): RestaurantCandidate | undefined => {
    return getCachedRestaurant(id) || seenRef.current.get(id) || allCandidates.find((c) => c.id === id);
  };
  // Each search fills the cache and can push a favourite out of it.
  for (const id of top4) {
    const place = getPlace(id);
    if (place) seenRef.current.set(id, place);
  }
  // What is sent replaces the list of the account: a place left out would be lost there.
  const getPlaceToSend = (id: string): RestaurantCandidate =>
    getPlace(id) ?? { id, name: id, address: "", latitude: 0, longitude: 0, mapUrl: UNKNOWN_PLACE_MAP_URL, provider: "curated" };

  // Debounced dynamic search calling universal restaurant search API
  useEffect(() => {
    const q = searchQuery.trim();
    if (q.length < 2) {
      setRemoteCandidates([]);
      setIsSearching(false);
      return;
    }

    setIsSearching(true);
    const controller = new AbortController();
    const timer = setTimeout(() => {
      searchRestaurants(q, { signal: controller.signal })
        .then((results) => {
          setRemoteCandidates(results);
          saveCachedRestaurants(results);
        })
        .catch(() => {
          // Keep whatever local results we have on network failure
        })
        .finally(() => {
          setIsSearching(false);
        });
    }, 300);

    return () => {
      clearTimeout(timer);
      controller.abort();
    };
  }, [searchQuery]);

  const handleRemove = (idToRemove: string) => {
    const nextIds = top4.filter((id) => id !== idToRemove);
    updateTop4(nextIds, nextIds.map(getPlaceToSend));
    doneRef.current?.focus();
  };

  const handleAdd = (cand: RestaurantCandidate) => {
    if (top4.includes(cand.id) || top4.length >= 4) return;
    saveCachedRestaurant(cand);
    const nextIds = [...top4, cand.id];
    updateTop4(nextIds, nextIds.map((id) => (id === cand.id ? cand : getPlaceToSend(id))));
    setSearchQuery("");
    (nextIds.length < 4 ? searchRef : doneRef).current?.focus();
  };

  // Combine remote search results with matching local candidates
  const qLower = searchQuery.trim().toLowerCase();
  const matchingLocal = qLower.length >= 2
    ? allCandidates.filter(
        (c) =>
          c.name.toLowerCase().includes(qLower) ||
          c.address.toLowerCase().includes(qLower),
      )
    : allCandidates;

  const combinedCandidates = qLower.length >= 2
    ? [...remoteCandidates, ...matchingLocal]
    : matchingLocal;

  const filteredCandidates = combinedCandidates
    .filter(
      (c, index, self) =>
        !top4.includes(c.id) && self.findIndex((x) => x.id === c.id) === index,
    )
    .slice(0, 10);

  // One that this device does not know can still be opened, and taken out.
  const places: Array<Pick<RestaurantCandidate, "id" | "name" | "imageUrl"> & { glyph?: GlyphName }> = top4.map((id) => {
    const place = getPlace(id);
    return place ? { ...place, glyph: getCuisineIcon(place) } : { id, name: tx("Restaurant") };
  });

  return (
    <section>
      <div className="profile-heading">
        <h2>{tx("My favourites")}</h2>
        {(isEditing || places.length > 0) && (
          <button ref={doneRef} type="button" className="text-button" aria-label={isEditing ? tx("Done") : tx("Edit favourites")} onClick={() => setIsEditing(!isEditing)}>
            {isEditing ? tx("Done") : tx("Edit")}
          </button>
        )}
      </div>

      <ul className="favourites">
        {places.map((place) => (
          <li key={place.id} className="favourite">
            <Link to={`/restaurant/${encodeURIComponent(place.id)}`}>
              <span className="favourite-photo">
                {place.imageUrl && !brokenPhotos.includes(place.imageUrl) ? (
                  <img src={place.imageUrl} alt="" loading="lazy" onError={() => setBrokenPhotos((current) => [...current, place.imageUrl!])} />
                ) : (
                  <CuisineGlyph name={place.glyph ?? "cutlery"} size={40} />
                )}
              </span>
              <b>{place.name}</b>
            </Link>
            {isEditing && (
              <button type="button" className="favourite-remove" onClick={() => handleRemove(place.id)} aria-label={`${tx("Remove")}: ${place.name}`}>
                <X size={20} aria-hidden="true" />
              </button>
            )}
          </li>
        ))}
        {Array.from({ length: 4 - places.length }, (_, index) => (
          <li key={`empty-${index}`}>
            <button type="button" className="favourite-add" onClick={() => { setIsEditing(true); searchRef.current?.focus(); }}>
              <Plus size={26} aria-hidden="true" />
              {tx("Add one")}
            </button>
          </li>
        ))}
      </ul>

      {isEditing && top4.length < 4 && (
        <div className="favourite-picker">
          <label className="search-field">
            <Search size={20} aria-hidden="true" />
            <input
              ref={searchRef}
              type="search"
              placeholder={tx("Search restaurant name…")}
              aria-label={tx("Search restaurant name…")}
              value={searchQuery}
              onChange={(e) => setSearchQuery(e.target.value)}
              autoFocus
            />
            {isSearching && <LoaderCircle size={20} className="spin" aria-hidden="true" />}
          </label>
          {filteredCandidates.length === 0 ? (
            <p>{isSearching ? tx("Searching restaurants…") : tx("No restaurants found.")}</p>
          ) : (
            <ul className="card-list card-rows">
              {filteredCandidates.map((cand) => (
                <li key={cand.id}>
                  <button type="button" onClick={() => handleAdd(cand)}>
                    <CuisineGlyph name={getCuisineIcon(cand)} size={26} />
                    <span>
                      {cand.name}
                      {cand.address && <small>{shortAddress(cand.address)}</small>}
                    </span>
                    <Plus size={19} aria-hidden="true" />
                  </button>
                </li>
              ))}
            </ul>
          )}
        </div>
      )}
    </section>
  );
}
