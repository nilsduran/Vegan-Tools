/** The hearts on dishes (issue 122). Kept apart from api.ts so that tests which mock that module keep working. */
import { checkedFetch } from "./api";

/** Puts (liked) or takes away a heart on a dish of one of the user's visits. */
export async function setDishHeartApi(
  userId: string,
  visitId: string,
  dish: string,
  liked: boolean,
  token: string,
): Promise<"ok" | "liked_elsewhere" | "error"> {
  try {
    await checkedFetch(
      `/v1/users/${encodeURIComponent(userId)}/visits/${encodeURIComponent(visitId)}/dishes/${encodeURIComponent(dish)}/heart`,
      { method: liked ? "PUT" : "DELETE", headers: { Authorization: `Bearer ${token}` } },
    );
    return "ok";
  } catch (error) {
    if ((error as { code?: string }).code === "DISH_LIKED_ELSEWHERE") return "liked_elsewhere";
    return "error";
  }
}

/** The hearts of this user, as { visitId, dish } pairs. */
export async function fetchUserDishHearts(userId: string, token: string): Promise<Array<{ visitId: string; dish: string }>> {
  try {
    const response = await checkedFetch(`/v1/users/${encodeURIComponent(userId)}/dish-hearts`, {
      headers: { Authorization: `Bearer ${token}` },
    });
    const json = (await response.json()) as { hearts?: Array<{ visitId: string; dish: string }> };
    return Array.isArray(json.hearts) ? json.hearts : [];
  } catch {
    return [];
  }
}

/** Hearts per dish of a restaurant, without who put them. */
export async function fetchRestaurantDishHearts(restaurantId: string): Promise<Record<string, number>> {
  try {
    const response = await checkedFetch(`/v1/dish-hearts?restaurantId=${encodeURIComponent(restaurantId)}`);
    const json = (await response.json()) as { hearts?: Record<string, number> };
    return json.hearts ?? {};
  } catch {
    return {};
  }
}
