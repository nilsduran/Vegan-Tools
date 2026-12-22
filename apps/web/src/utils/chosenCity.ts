/**
 * @file chosenCity.ts
 * @description Remembers the city a person picks, so it is still there after a reload.
 * Only an explicit choice is stored, and only on this device: never a GPS or IP position.
 */

const STORAGE_KEY = "vegan-tools-city";

export interface ChosenCity {
  name: string;
  latitude: number;
  longitude: number;
  hubId?: string;
}

export function getChosenCity(): ChosenCity | undefined {
  try {
    const saved = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null") as Partial<ChosenCity> | null;
    if (!saved || typeof saved.name !== "string" || !saved.name) return undefined;
    if (!Number.isFinite(saved.latitude) || !Number.isFinite(saved.longitude)) return undefined;
    return saved as ChosenCity;
  } catch {
    return undefined;
  }
}

/** Saves the choice; without a city, goes back to detecting the location. */
export function setChosenCity(city: ChosenCity | undefined): void {
  try {
    if (city) localStorage.setItem(STORAGE_KEY, JSON.stringify(city));
    else localStorage.removeItem(STORAGE_KEY);
  } catch {
    // Private browsing or full storage: the choice lasts until the page closes.
  }
}
