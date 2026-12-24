import { useEffect, useState } from "react";
import { isLiked, isWantToGo, toggleLiked, toggleWantToGo } from "./userLists";

/** Whether the person has liked a place or wants to go. Signed out, neither. */
export function useSavedPlace(restaurantId: string | undefined, isSignedIn: boolean) {
  const read = () => ({
    liked: Boolean(restaurantId) && isSignedIn && isLiked(restaurantId!),
    wantToGo: Boolean(restaurantId) && isSignedIn && isWantToGo(restaurantId!),
  });
  const [saved, setSaved] = useState(read);

  useEffect(() => {
    const update = () => setSaved(read());
    update();
    // Every change to the lists says so, also those made from the lists dialog.
    window.addEventListener("vt-user-lists-updated", update);
    return () => window.removeEventListener("vt-user-lists-updated", update);
  }, [restaurantId, isSignedIn]);

  return {
    ...saved,
    /** After signing in: while signed out, a place already in the list looked as if it was not. */
    add: (list: "liked" | "wantToGo") => {
      if (!restaurantId) return;
      if (list === "liked" && !isLiked(restaurantId)) toggleLiked(restaurantId);
      if (list === "wantToGo" && !isWantToGo(restaurantId)) toggleWantToGo(restaurantId);
    },
    toggleLiked: () => {
      if (restaurantId) toggleLiked(restaurantId);
    },
    toggleWantToGo: () => {
      if (restaurantId) toggleWantToGo(restaurantId);
    },
  };
}
