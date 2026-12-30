/** The heart of a dish, with how many people have given it one. */
import { useState } from "react";
import { Heart } from "lucide-react";
import type { DishHearts } from "../dish-hearts";
import { tx } from "../i18n";
import { AuthDialog } from "./AuthDialog";
import "./DishHeartButton.css";

export function DishHeartButton({ hearts, dish, label }: { hearts: DishHearts; dish: string; label: string }) {
  const [askingSignIn, setAskingSignIn] = useState(false);
  const liked = hearts.mine.has(dish);
  const count = hearts.counts[dish] ?? 0;
  return (
    <>
      <button
        type="button"
        className="dish-heart-button"
        aria-pressed={liked}
        aria-label={`${tx("Really liked it")}: ${label}${count > 0 ? ` (${count})` : ""}`}
        title={tx("Really liked it")}
        onClick={() => (hearts.signedIn ? void hearts.toggle(dish) : setAskingSignIn(true))}
      >
        <Heart size={18} aria-hidden="true" fill={liked ? "currentColor" : "none"} />
        {count > 0 && <span>{count}</span>}
      </button>
      {askingSignIn && (
        <AuthDialog
          isOpen
          title={tx("Sign in to like a dish")}
          subtitle={tx("Others see how many people liked each dish.")}
          onClose={() => setAskingSignIn(false)}
          onSuccess={() => setAskingSignIn(false)}
        />
      )}
    </>
  );
}
