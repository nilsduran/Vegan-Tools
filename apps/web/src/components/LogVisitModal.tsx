/**
 * @file LogVisitModal.tsx
 * @description Unified modal dialog allowing users to record a restaurant review and visit log.
 * Leaves (no default rating), optional date, dishes and notes. The dishes are folded, so that
 * the form stays short.
 */

import { Fragment, useState, useRef, useEffect, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { CalendarDays, Check, ChevronDown, Heart, Plus, Trash2, X } from "lucide-react";
import { deleteVisitLog, getLogsForRestaurant, saveVisitLog, sendVisit, type RestaurantVisitLog } from "../utils/diary";
import { useAuth } from "../auth";
import { fetchRestaurantDishHearts, fetchUserDishHearts, setDishHeartApi } from "../dish-hearts";
import type { DishMark } from "../utils/diaryDishes";
import { tx } from "../i18n";
import { useDialog } from "../utils/dialog";
import { LeafRating } from "./LeafRating";
import "./LogVisitModal.css";

/** Dishes of the menu offered to tap. The rest can be typed. */
const SUGGESTED_DISHES = 8;

/** The API rejects longer reviews. */
const MAX_REVIEW_LENGTH = 500;

/** A free server takes up to a minute to wake up: past this, better to say it is pending than to wait. */
const SEND_WAIT_MS = 4_000;

interface LogVisitModalProps {
  restaurant: {
    id: string;
    name: string;
    address?: string;
    imageUrl?: string;
    cuisine?: string;
  };
  initialLog?: RestaurantVisitLog | null;
  /** What a new entry starts with. If it comes later, it only fills what is still blank. */
  initialRating?: number;
  initialNotes?: string;
  /** Without a date: to correct a review whose visit is not known. */
  isUndated?: boolean;
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (log: RestaurantVisitLog) => void;
  onDeleted?: (logId: string) => void;
  menuDishes?: string[];
  /** The dishes that have to be asked for to be vegan. */
  menuDishMarks?: Record<string, DishMark>;
}

export function LogVisitModal({
  restaurant,
  initialLog,
  initialRating = 0,
  initialNotes = "",
  isUndated = false,
  isOpen,
  onClose,
  onSaved,
  onDeleted,
  menuDishes,
  menuDishMarks,
}: LogVisitModalProps) {
  const { user, token } = useAuth();
  const todayStr = new Date().toISOString().slice(0, 10);

  /** Empty when the person does not remember the day. */
  const [visitDate, setVisitDate] = useState<string>(initialLog ? initialLog.visitDate ?? "" : isUndated ? "" : todayStr);
  const [rating, setRating] = useState<number>(initialLog?.rating || initialRating);
  const [notes, setNotes] = useState<string>(initialLog ? initialLog.notes || "" : initialNotes);
  const [dishesList, setDishesList] = useState<string[]>(initialLog?.dishesTried || []);
  const [customDishInput, setCustomDishInput] = useState<string>("");
  /** Dishes of this saved visit that the person has given a heart. */
  const [hearts, setHearts] = useState<Set<string>>(new Set());
  const [heartNote, setHeartNote] = useState<string>("");
  /** Hearts per dish of the restaurant: the most liked are offered first. */
  const [restaurantHearts, setRestaurantHearts] = useState<Record<string, number>>({});

  useEffect(() => {
    if (!isOpen || !restaurant.id) return;
    let active = true;
    void fetchRestaurantDishHearts(restaurant.id).then((counts) => {
      if (active) setRestaurantHearts(counts);
    });
    return () => {
      active = false;
    };
  }, [isOpen, restaurant.id]);

  // The hearts of this visit only exist once it is saved: load them when it is opened.
  useEffect(() => {
    if (!isOpen || !initialLog?.id || !user || !token) return;
    let active = true;
    void fetchUserDishHearts(user.id, token).then((list) => {
      if (active) setHearts(new Set(list.filter((h) => h.visitId === initialLog.id).map((h) => h.dish)));
    });
    return () => {
      active = false;
    };
  }, [isOpen, initialLog?.id, user, token]);

  const toggleHeart = async (dish: string) => {
    if (!initialLog?.id || !user || !token) return;
    const liked = !hearts.has(dish);
    setHeartNote("");
    const result = await setDishHeartApi(user.id, initialLog.id, dish, liked, token);
    if (result === "ok") {
      setHearts((prev) => {
        const next = new Set(prev);
        if (liked) next.add(dish);
        else next.delete(dish);
        return next;
      });
    } else if (result === "liked_elsewhere") {
      setHeartNote(tx("You already liked this dish on another visit of this restaurant."));
    } else {
      setHeartNote(tx("The heart could not be saved. Try again."));
    }
  };
  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<"editing" | "sending" | "saved" | "pending">("editing");
  const [savedLog, setSavedLog] = useState<RestaurantVisitLog | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initialLog) {
      setVisitDate(initialLog.visitDate ?? "");
      setRating(initialLog.rating || 0);
      setNotes(initialLog.notes || "");
      setDishesList(initialLog.dishesTried || []);
    } else {
      setVisitDate(isUndated ? "" : todayStr);
      setRating(initialRating);
      setNotes(initialNotes);
      setDishesList([]);
    }
    setValidationError(null);
  }, [initialLog, isOpen]);

  useEffect(() => {
    setRating((current) => current || initialRating);
    setNotes((current) => current || initialNotes);
  }, [initialRating, initialNotes]);

  useEffect(() => {
    return () => {
      if (timerRef.current) {
        clearTimeout(timerRef.current);
      }
    };
  }, []);

  // It can be closed before the account has answered: the visit is already on the device.
  const close = () => {
    if (savedLog) onSaved?.(savedLog);
    onClose();
  };

  const dialogRef = useDialog(isOpen, close);

  if (!isOpen) return null;

  const handleAddDish = () => {
    const clean = customDishInput.trim();
    if (!clean) return;
    if (!dishesList.includes(clean)) {
      setDishesList((prev) => [...prev, clean]);
    }
    setCustomDishInput("");
  };

  const toggleDish = (dish: string) => {
    setDishesList((prev) => (prev.includes(dish) ? prev.filter((d) => d !== dish) : [...prev, dish]));
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || status !== "editing") return;
    setValidationError(null);

    if (!(rating > 0)) {
      setValidationError(tx("Choose the leaves to save the visit."));
      return;
    }
    const otherVisits = getLogsForRestaurant(restaurant.id, user.id).filter((log) => log.id !== initialLog?.id);
    // The review is about the last visit: an older one does not replace it.
    const day = visitDate || (initialLog?.createdAt.slice(0, 10) ?? todayStr);
    const isLastVisit = !otherVisits.some((log) => (log.visitDate ?? log.createdAt.slice(0, 10)) > day);
    const comment = notes.trim();
    const fitsReview = comment.length <= MAX_REVIEW_LENGTH;
    // In an old entry with long notes, never published, the rest can still be changed.
    const isNewReview = comment !== (initialLog?.notes ?? "") || rating !== initialLog?.rating;
    if (isLastVisit && !fitsReview && isNewReview) {
      setValidationError(tx("A review can have up to 500 characters. Shorten the notes to publish it."));
      return;
    }

    // There is one entry per day: another one would replace it.
    if (visitDate && visitDate !== initialLog?.visitDate && otherVisits.some((log) => log.visitDate === visitDate)) {
      setValidationError(tx("You already have a visit on this day. Edit it, or choose another day."));
      return;
    }

    let saved: RestaurantVisitLog;
    try {
      saved = saveVisitLog({
        id: initialLog?.id,
        userId: user.id,
        restaurantId: restaurant.id,
        restaurantName: restaurant.name,
        restaurantAddress: restaurant.address,
        restaurantImage: restaurant.imageUrl,
        cuisine: restaurant.cuisine,
        visitDate: visitDate || undefined,
        rating,
        notes: comment,
        dishesTried: dishesList,
        tags: initialLog?.tags,
        review:
          isLastVisit && fitsReview && isNewReview
            ? {
                leavesScore: rating,
                comment,
              }
            : undefined,
      });
    } catch {
      setValidationError(tx("The visit was not saved: this device has no space left. Deleting an old visit with photos frees some."));
      return;
    }

    setSavedLog(saved);
    setStatus("sending");
    const tooLong = new Promise<boolean>((resolve) => {
      timerRef.current = setTimeout(() => resolve(false), SEND_WAIT_MS);
    });
    const sent = token ? await Promise.race([sendVisit(saved, token), tooLong]) : false;
    if (timerRef.current) clearTimeout(timerRef.current);
    if (!dialogRef.current) return; // Closed meanwhile.

    if (!sent) {
      setStatus("pending");
      return;
    }
    setStatus("saved");
    timerRef.current = setTimeout(() => {
      onSaved?.(saved);
      onClose();
    }, 600);
  };

  const handleDelete = () => {
    if (!initialLog || !user) return;
    if (confirm(tx("Are you sure you want to delete this visit?"))) {
      deleteVisitLog(initialLog.id, user.id, token || undefined);
      onDeleted?.(initialLog.id);
      onClose();
    }
  };

  // The most liked vegan dishes first (the menu's order between equals), at most SUGGESTED_DISHES.
  const suggestedDishes = [...new Set(menuDishes)]
    .map((dish, index) => ({ dish, index }))
    .sort((a, b) => (restaurantHearts[b.dish] ?? 0) - (restaurantHearts[a.dish] ?? 0) || a.index - b.index)
    .map(({ dish }) => dish)
    .slice(0, SUGGESTED_DISHES);
  const dishes = [...suggestedDishes, ...dishesList.filter((dish) => !suggestedDishes.includes(dish))];

  // Out of the map's panel: its blur filter would trap a fixed dialog inside it, under the header.
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" onClick={close} role="dialog" aria-modal="true" aria-labelledby="log-visit-title log-visit-subtitle">
      <div className="sheet" onClick={(e) => e.stopPropagation()}>
        <div className="sheet-head">
          <div>
            <h2 id="log-visit-title">{restaurant.name}</h2>
            <p id="log-visit-subtitle">{initialLog ? tx("Edit visit") : tx("Log a visit")}</p>
          </div>
          <button type="button" className="sheet-close" onClick={close} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        {!user ? (
          <div className="sheet-form">
            <div className="sheet-body">
              <p>{tx("An account is required to log visits and reviews.")}</p>
            </div>
            <div className="sheet-actions">
              <button type="button" className="primary-button" onClick={onClose}>{tx("Close")}</button>
            </div>
          </div>
        ) : status === "pending" ? (
          <div className="sheet-form">
            <div className="sheet-body" role="alert">
              <p>
                {savedLog?.unpublishedReview
                  ? tx("Your visit is saved on this device, but the review is not published yet. Both will be sent the next time you open your profile.")
                  : tx("Your visit is saved on this device, but not in your account yet. It will be sent the next time you open your profile.")}
              </p>
            </div>
            <div className="sheet-actions">
              <button type="button" className="primary-button" onClick={close} autoFocus>{tx("Close")}</button>
            </div>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="sheet-form">
            <div className="sheet-body">
              <div className="leaves-to-rate">
                <LeafRating
                  value={rating}
                  interactive
                  onChange={(val) => {
                    setRating(val);
                    setValidationError(null);
                  }}
                  size={40}
                  activeColor="var(--lime)"
                  emptyColor="var(--on-green-soft)"
                  ariaLabel={tx("Rating")}
                />
              </div>

              <div className="visit-date">
                <CalendarDays size={21} aria-hidden="true" />
                <label htmlFor="visit-date-input">{tx("Visit date")}</label>
                <input
                  id="visit-date-input"
                  type="date"
                  value={visitDate}
                  max={todayStr}
                  onChange={(e) => setVisitDate(e.target.value)}
                />
                {visitDate && (
                  <button type="button" className="icon-button" onClick={() => setVisitDate("")} aria-label={tx("Remove the date")} title={tx("Remove the date")}>
                    <X size={18} aria-hidden="true" />
                  </button>
                )}
              </div>

              <details className="visit-fold">
                <summary>
                  <h3>{tx("What did you eat?")}</h3>
                  {dishesList.length > 0 && <span className="visit-fold-count">{dishesList.length}</span>}
                  <ChevronDown size={22} aria-hidden="true" />
                </summary>
                {dishes.length > 0 && (
                  <div className="chips">
                    {dishes.map((dish) => {
                      const isChosen = dishesList.includes(dish);
                      return (
                        <Fragment key={dish}>
                        <button type="button" className={`filter-pill ${isChosen ? "active" : ""}${menuDishMarks?.[dish]?.suggested ? " dish-suggested" : ""}`} aria-pressed={isChosen} onClick={() => toggleDish(dish)}>
                          {isChosen ? <X size={15} aria-hidden="true" /> : <Plus size={15} aria-hidden="true" />}
                          <span>{dish}</span>
                          {menuDishMarks?.[dish] && <small className="dish-mark">{menuDishMarks[dish].text}</small>}
                        </button>
                        {isChosen && initialLog?.id && (initialLog.dishesTried ?? []).includes(dish) && (
                          <button
                            type="button"
                            className={`filter-pill dish-heart ${hearts.has(dish) ? "active" : ""}`}
                            aria-pressed={hearts.has(dish)}
                            aria-label={tx("Really liked it")}
                            onClick={() => void toggleHeart(dish)}
                          >
                            <Heart size={15} aria-hidden="true" fill={hearts.has(dish) ? "currentColor" : "none"} />
                          </button>
                        )}
                        </Fragment>
                      );
                    })}
                  </div>
                )}
                {heartNote && <p className="visit-heart-note" role="status">{heartNote}</p>}
                <div className="visit-other-dish">
                  <label className="field">
                    <span>{tx("Another dish")}</span>
                    <input
                      type="text"
                      placeholder={tx("Type its name")}
                      value={customDishInput}
                      onChange={(e) => setCustomDishInput(e.target.value)}
                      onKeyDown={(e) => {
                        if (e.key === "Enter") {
                          e.preventDefault();
                          handleAddDish();
                        }
                      }}
                    />
                  </label>
                  <button type="button" className="secondary-button" onClick={handleAddDish} disabled={!customDishInput.trim()}>
                    {tx("Add")}
                  </button>
                </div>
              </details>

              <h3>{tx("How was it?")}</h3>
              <label className="field">
                <span>{tx("Notes and review")}</span>
                <textarea
                  rows={3}
                  placeholder={tx("The food, the service, the vegan options…")}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                />
              </label>

              {initialLog && (
                <button type="button" className="visit-delete" onClick={handleDelete}>
                  <Trash2 size={18} aria-hidden="true" />
                  <span>{tx("Delete visit")}</span>
                </button>
              )}
            </div>

            <div className="sheet-actions">
              {validationError && <p role="alert" className="sheet-alert">{validationError}</p>}
              <button type="button" className="secondary-button" onClick={close}>
                {status === "editing" ? tx("Cancel") : tx("Close")}
              </button>
              <button type="submit" className="primary-button" disabled={status !== "editing"}>
                {status === "sending" ? (
                  <span>{tx("Saving…")}</span>
                ) : status === "saved" ? (
                  <>
                    <Check size={18} aria-hidden="true" />
                    <span>{tx("Saved!")}</span>
                  </>
                ) : (
                  <span>{tx("Save visit")}</span>
                )}
              </button>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
