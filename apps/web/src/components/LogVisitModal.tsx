/**
 * @file LogVisitModal.tsx
 * @description Unified modal dialog allowing users to record a restaurant review and visit log.
 * Integrates leaves rating (1 to 5, no default rating), optional visit date, dishes tried,
 * personal notes/review, and tags. Dishes and tags are folded, so that the form stays short.
 */

import { useState, useRef, useEffect, type FormEvent } from "react";
import { createPortal } from "react-dom";
import { Calendar, Check, ChevronDown, Plus, Trash2, X } from "lucide-react";
import { deleteVisitLog, saveVisitLog, sendVisit, type RestaurantVisitLog } from "../utils/diary";
import { useAuth } from "../auth";
import { tx, useLanguage } from "../i18n";
import { useLifestyle } from "../lifestyle";
import { useDialog } from "../utils/dialog";
import { LeafRating } from "./LeafRating";
import { CATEGORY_FILTERS } from "./FilterPills";

export const STANDARD_VENUE_TAGS = CATEGORY_FILTERS.map((f) => ({
  id: f.id,
  labelKey: f.labelKey,
  icon: f.icon,
}));

/** The API rejects longer reviews, and more tags (the database does not keep them yet). */
const MAX_REVIEW_LENGTH = 500;
const MAX_REVIEW_TAGS = 12;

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
  isOpen: boolean;
  onClose: () => void;
  onSaved?: (log: RestaurantVisitLog) => void;
  onDeleted?: (logId: string) => void;
  menuDishes?: string[];
}

export function LogVisitModal({
  restaurant,
  initialLog,
  initialRating = 0,
  initialNotes = "",
  isOpen,
  onClose,
  onSaved,
  onDeleted,
  menuDishes,
}: LogVisitModalProps) {
  const { user, token } = useAuth();
  const { lifestyle } = useLifestyle();
  const language = useLanguage();
  const todayStr = new Date().toISOString().slice(0, 10);

  const [hasDate, setHasDate] = useState<boolean>(
    initialLog ? Boolean(initialLog.visitDate) : true,
  );
  const [visitDate, setVisitDate] = useState<string>(initialLog?.visitDate || todayStr);
  const [rating, setRating] = useState<number>(initialLog?.rating || initialRating);
  const [notes, setNotes] = useState<string>(initialLog ? initialLog.notes || "" : initialNotes);
  const [dishesList, setDishesList] = useState<string[]>(initialLog?.dishesTried || []);
  const [selectedTags, setSelectedTags] = useState<string[]>(initialLog?.tags || []);
  const [customDishInput, setCustomDishInput] = useState<string>("");
  const [validationError, setValidationError] = useState<string | null>(null);
  const [status, setStatus] = useState<"editing" | "sending" | "saved" | "pending">("editing");
  const [savedLog, setSavedLog] = useState<RestaurantVisitLog | null>(null);

  const timerRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  useEffect(() => {
    if (initialLog) {
      setHasDate(Boolean(initialLog.visitDate));
      setVisitDate(initialLog.visitDate || todayStr);
      setRating(initialLog.rating || 0);
      setNotes(initialLog.notes || "");
      setDishesList(initialLog.dishesTried || []);
      setSelectedTags(initialLog.tags || []);
    } else {
      setHasDate(true);
      setVisitDate(todayStr);
      setRating(initialRating);
      setNotes(initialNotes);
      setDishesList([]);
      setSelectedTags([]);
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

  const handleAddDish = (dishName?: string) => {
    const clean = (dishName || customDishInput).trim();
    if (!clean) return;
    if (!dishesList.includes(clean)) {
      setDishesList((prev) => [...prev, clean]);
    }
    setCustomDishInput("");
  };

  const handleRemoveDish = (dishToRemove: string) => {
    setDishesList((prev) => prev.filter((d) => d !== dishToRemove));
  };

  const toggleTag = (tagId: string) => {
    setSelectedTags((prev) =>
      prev.includes(tagId) ? prev.filter((t) => t !== tagId) : [...prev, tagId],
    );
  };

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user || status !== "editing") return;
    setValidationError(null);

    // Only a rated visit is published as a review.
    const comment = notes.trim();
    const fitsReview = comment.length <= MAX_REVIEW_LENGTH;
    // In an old entry with long notes, never published, the rest can still be changed.
    const isNewReview = comment !== initialLog?.notes || rating !== initialLog?.rating;
    if (rating > 0 && !fitsReview && isNewReview) {
      setValidationError(tx("A review can have up to 500 characters. Shorten the notes to publish it."));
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
        visitDate: hasDate && visitDate ? visitDate : undefined,
        rating: rating > 0 ? rating : (initialLog?.rating ?? 4.5),
        // Left blank in a new entry: if there is already one from that day, it keeps its own.
        notes: comment || initialLog || initialNotes ? comment : undefined,
        dishesTried: initialLog || dishesList.length > 0 ? dishesList : undefined,
        tags: initialLog || selectedTags.length > 0 ? selectedTags : undefined,
        review:
          rating > 0 && fitsReview
            ? {
                leavesScore: rating,
                comment,
                userName: user.username || user.name || "Usuari",
                userLifestyle: lifestyle,
                tags: selectedTags.slice(0, MAX_REVIEW_TAGS),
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

  // Out of the map's panel: its blur filter would trap a fixed dialog inside it, under the header.
  return createPortal(
    <div ref={dialogRef} tabIndex={-1} className="auth-dialog-backdrop" onClick={close} role="dialog" aria-modal="true" aria-labelledby="log-visit-title">
      <div
        className="auth-dialog-modal log-visit-modal-card"
        onClick={(e) => e.stopPropagation()}
      >
        <div className="auth-dialog-header">
          <div>
            <h2 id="log-visit-title" className="auth-dialog-title">{initialLog ? tx("Edit review & visit log") : tx("Log a restaurant visit & review")}</h2>
            <p className="auth-dialog-subtitle">{restaurant.name}</p>
          </div>
          <button
            type="button"
            className="auth-dialog-close-btn"
            onClick={close}
            aria-label={tx("Close")}
          >
            <X size={20} />
          </button>
        </div>

        {!user ? (
          <div className="log-visit-auth-required">
            <p>{tx("An account is required to log visits and reviews.")}</p>
            <button
              type="button"
              className="primary-button"
              onClick={onClose}
            >
              <span>{tx("Close")}</span>
            </button>
          </div>
        ) : status === "pending" ? (
          <div className="log-visit-auth-required" role="alert">
            <p>
              {savedLog?.unpublishedReview
                ? tx("Your visit is saved on this device, but the review is not published yet. Both will be sent the next time you open your profile.")
                : tx("Your visit is saved on this device, but not in your account yet. It will be sent the next time you open your profile.")}
            </p>
            <button type="button" className="primary-button" onClick={close} autoFocus>
              <span>{tx("Close")}</span>
            </button>
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="log-visit-form">
            {validationError && (
              <div
                role="alert"
                style={{
                  padding: "0.6rem 0.85rem",
                  borderRadius: "8px",
                  background: "#fef2f2",
                  color: "#dc2626",
                  fontSize: "0.85rem",
                  fontWeight: 600,
                  marginBottom: "0.75rem",
                }}
              >
                {validationError}
              </div>
            )}

            {/* Letterboxd-style Leaf Rating (1.0 to 5.0) - No default rating */}
            <div className="log-visit-field">
              <div className="log-visit-rating-header">
                <label className="log-visit-label">
                  <span>{tx("Rating")}</span>
                </label>
                <span className="log-visit-rating-display" style={{ color: rating > 0 ? "var(--green)" : "var(--muted)" }}>
                  {rating > 0 ? `${rating.toFixed(1)} / 5.0` : tx("Tap leaves to rate")}
                </span>
              </div>

              <div style={{ display: "flex", justifyContent: "center", padding: "0.5rem 0" }}>
                <LeafRating
                  value={rating}
                  interactive
                  onChange={(val) => {
                    setRating(val);
                    setValidationError(null);
                  }}
                  size={26}
                  ariaLabel={tx("Rating")}
                />
              </div>
            </div>

            {/* Visit Date Toggle (Optional, defaults to today) */}
            <div className="log-visit-field">
              <div className="log-visit-date-toggle-header">
                <label htmlFor="visit-date-checkbox" className="log-visit-checkbox-label">
                  <input
                    id="visit-date-checkbox"
                    type="checkbox"
                    checked={hasDate}
                    onChange={(e) => setHasDate(e.target.checked)}
                  />
                  <span>
                    <Calendar size={14} aria-hidden="true" />
                    {tx("Include visit date (defaults to today)")}
                  </span>
                </label>
                {!hasDate && (
                  <span className="log-visit-nodate-badge">{tx("Without specific date")}</span>
                )}
              </div>

              {hasDate && (
                <div style={{ marginTop: "0.4rem" }}>
                  <input
                    id="visit-date-input"
                    type="date"
                    aria-label={tx("Visit date")}
                    className="log-visit-input"
                    value={visitDate}
                    max={todayStr}
                    onChange={(e) => setVisitDate(e.target.value)}
                  />
                </div>
              )}
            </div>

            {/* Review Notes / Comment */}
            <div className="log-visit-field">
              <label htmlFor="notes-input" className="log-visit-label">
                <span>{tx("Notes and review")}</span>
              </label>
              <textarea
                id="notes-input"
                className="log-visit-textarea"
                rows={3}
                placeholder={tx("How was the food, service and plant-based options?")}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
              />
            </div>

            {/* Dishes Section: Quick Suggestions from Menu + Free Text for Off-Menu Specials */}
            <details className="log-visit-fold">
              <summary>
                <span>🌱 {tx("Dishes")}</span>
                {dishesList.length > 0 && <span className="log-visit-fold-count">{dishesList.length}</span>}
                <ChevronDown aria-hidden="true" />
              </summary>

              {dishesList.length > 0 && (
                <div className="log-visit-selected-tags">
                  {dishesList.map((dish) => (
                    <span key={dish} className="log-visit-dish-tag">
                      <span>{dish}</span>
                      <button
                        type="button"
                        onClick={() => handleRemoveDish(dish)}
                        aria-label={`${tx("Remove")} ${dish}`}
                        className="log-visit-tag-remove-btn"
                      >
                        <X size={12} />
                      </button>
                    </span>
                  ))}
                </div>
              )}

              {menuDishes && menuDishes.length > 0 && (
                <div className="log-visit-menu-suggestions">
                  <span className="log-visit-suggestions-label">
                    🍴 {tx("Menu suggestions")}:
                  </span>
                  <div className="log-visit-suggestion-chips">
                    {menuDishes
                      .filter((d) => !dishesList.includes(d))
                      .slice(0, 8)
                      .map((dish) => (
                        <button
                          key={dish}
                          type="button"
                          className="log-visit-dish-chip"
                          onClick={() => handleAddDish(dish)}
                        >
                          <Plus size={11} aria-hidden="true" />
                          <span>{dish}</span>
                        </button>
                      ))}
                  </div>
                </div>
              )}

              <div className="log-visit-dish-add-row">
                <input
                  id="custom-dish-input"
                  type="text"
                  className="log-visit-input"
                  placeholder={tx("Type a dish name (or off-menu special)…")}
                  aria-label={tx("Dishes")}
                  value={customDishInput}
                  onChange={(e) => setCustomDishInput(e.target.value)}
                  onKeyDown={(e) => {
                    if (e.key === "Enter") {
                      e.preventDefault();
                      handleAddDish();
                    }
                  }}
                />
                <button
                  type="button"
                  className="secondary-button log-visit-add-dish-btn"
                  onClick={() => handleAddDish()}
                  disabled={!customDishInput.trim()}
                >
                  <Plus size={14} aria-hidden="true" />
                  <span>{tx("Add")}</span>
                </button>
              </div>
            </details>

            {/* The same list as the map filters, but these tags do not change them. */}
            <details className="log-visit-fold">
              <summary>
                <span>🏷️ {tx("Tags")}</span>
                {selectedTags.length > 0 && <span className="log-visit-fold-count">{selectedTags.length}</span>}
                <ChevronDown aria-hidden="true" />
              </summary>
              <div style={{ display: "flex", flexWrap: "wrap", gap: "0.4rem" }}>
                {CATEGORY_FILTERS.filter((t) => t.id !== "menu_catala" || language === "ca").map((t) => {
                  const isSelected = selectedTags.includes(t.id);
                  return (
                    <button
                      key={t.id}
                      type="button"
                      aria-pressed={isSelected}
                      onClick={() => toggleTag(t.id)}
                      style={{
                        display: "inline-flex",
                        alignItems: "center",
                        gap: "0.3rem",
                        background: isSelected ? "var(--green, #047857)" : "var(--bg-subtle, #f1f5f9)",
                        color: isSelected ? "#ffffff" : "var(--text, #1e293b)",
                        border: `1px solid ${isSelected ? "var(--green, #047857)" : "var(--line, #cbd5e1)"}`,
                        padding: "0.3rem 0.65rem",
                        borderRadius: "999px",
                        fontSize: "0.82rem",
                        fontWeight: 600,
                        cursor: "pointer",
                        transition: "all 0.15s ease",
                      }}
                    >
                      {t.icon && <span aria-hidden="true">{t.icon}</span>}
                      <span>{tx(t.labelKey)}</span>
                    </button>
                  );
                })}
              </div>
            </details>

            {/* Form Actions */}
            <div className="log-visit-actions-bar">
              {initialLog && (
                <button
                  type="button"
                  className="log-visit-delete-btn"
                  onClick={handleDelete}
                  title={tx("Delete visit")}
                >
                  <Trash2 size={16} aria-hidden="true" />
                  <span>{tx("Delete visit")}</span>
                </button>
              )}

              <div className="log-visit-actions">
                <button
                  type="button"
                  className="secondary-button"
                  onClick={close}
                >
                  {status === "editing" ? tx("Cancel") : tx("Close")}
                </button>
                <button
                  type="submit"
                  className="primary-button log-visit-submit-btn"
                  disabled={status !== "editing"}
                >
                  {status === "sending" ? (
                    <span>{tx("Saving…")}</span>
                  ) : status === "saved" ? (
                    <>
                      <Check size={16} aria-hidden="true" />
                      <span>{tx("Saved!")}</span>
                    </>
                  ) : (
                    <span>{tx("Save visit & review")}</span>
                  )}
                </button>
              </div>
            </div>
          </form>
        )}
      </div>
    </div>,
    document.body,
  );
}
