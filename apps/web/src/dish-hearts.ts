/** The hearts on dishes (issue 122). Kept apart from api.ts so that tests which mock that module keep working. */
import { useEffect, useState } from "react";
import { checkedFetch } from "./api";
import { useAuth } from "./auth";

/** Told to every list on the page when a heart is put or taken away. */
const CHANGED = "vegan-tools:dish-hearts";

export async function setDishHeartApi(userId: string, restaurantId: string, dish: string, liked: boolean, token: string): Promise<boolean> {
  try {
    const query = new URLSearchParams({ restaurantId, dish });
    await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/dish-hearts?${query}`, {
      method: liked ? "PUT" : "DELETE",
      headers: { Authorization: `Bearer ${token}` },
    });
    return true;
  } catch {
    return false;
  }
}

async function fetchUserDishHearts(userId: string, token: string): Promise<Array<{ restaurantId: string; dish: string }>> {
  try {
    const response = await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/dish-hearts`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await response.json()) as { hearts?: Array<{ restaurantId: string; dish: string }> };
    return Array.isArray(json.hearts) ? json.hearts : [];
  } catch {
    return [];
  }
}

async function fetchRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>> {
  try {
    const response = await checkedFetch(`/v1/dish-hearts?restaurantId=${encodeURIComponent(restaurantId)}`);
    const json = (await response.json()) as { hearts?: Record<string, number> };
    return json.hearts ?? {};
  } catch {
    return {};
  }
}

/** Calls `listener` whenever a heart of this restaurant changes anywhere on the page. */
export function onDishHeartsChanged(restaurantId: string, listener: () => void): () => void {
  const handle = (event: Event) => {
    if ((event as CustomEvent<string>).detail === restaurantId) listener();
  };
  window.addEventListener(CHANGED, handle);
  return () => window.removeEventListener(CHANGED, handle);
}

export interface DishHearts {
  /** Hearts per dish of the place, kept up to date. */
  counts: Record<string, number>;
  /** The counts as first read, to order by: a list must not move under the finger. */
  order: Record<string, number>;
  /** The dishes this person has given a heart. */
  mine: Set<string>;
  signedIn: boolean;
  /** The last heart could not be saved. */
  failed: boolean;
  toggle: (dish: string) => Promise<void>;
}

/** Nothing is read or written without a restaurant. */
export function useDishHearts(restaurantId: string | undefined): DishHearts {
  const { user, token } = useAuth();
  const userId = user?.id;
  const [counts, setCounts] = useState<Record<string, number>>({});
  const [order, setOrder] = useState<Record<string, number>>({});
  const [mine, setMine] = useState<Set<string>>(new Set());
  const [failed, setFailed] = useState(false);

  useEffect(() => {
    if (!restaurantId) return;
    let active = true;
    let first = true;
    const load = () => {
      void fetchRestaurantDishHearts(restaurantId).then((read) => {
        if (!active) return;
        setCounts(read);
        if (first) setOrder(read);
        first = false;
      });
    };
    load();
    const stop = onDishHeartsChanged(restaurantId, load);
    return () => {
      active = false;
      stop();
    };
  }, [restaurantId]);

  useEffect(() => {
    setMine(new Set());
    if (!restaurantId || !userId || !token) return;
    let active = true;
    const load = () => {
      void fetchUserDishHearts(userId, token).then((list) => {
        if (active) setMine(new Set(list.filter((heart) => heart.restaurantId === restaurantId).map((heart) => heart.dish)));
      });
    };
    load();
    const stop = onDishHeartsChanged(restaurantId, load);
    return () => {
      active = false;
      stop();
    };
  }, [restaurantId, userId, token]);

  const toggle = async (dish: string) => {
    if (!restaurantId || !userId || !token) return;
    setFailed(false);
    const saved = await setDishHeartApi(userId, restaurantId, dish, !mine.has(dish), token);
    if (saved) window.dispatchEvent(new CustomEvent(CHANGED, { detail: restaurantId }));
    else setFailed(true);
  };

  return { counts, order, mine, signedIn: Boolean(userId && token), failed, toggle };
}
