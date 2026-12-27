import { createPortal } from "react-dom";
import { useState, type FormEvent } from "react";
import {
  AlertCircle,
  AlertTriangle,
  Ban,
  CheckCircle,
  Globe,
  Loader2,
  Lock,
  MapPin,
  Pencil,
  X,
} from "lucide-react";
import { getRestaurantDiet, type RestaurantCandidate, type RestaurantEditRequest } from "@vegan-tools/domain";
import { useAuth } from "../auth";
import { submitRestaurantEdit } from "../api";
import { tx } from "../i18n";
import { saveErrorText } from "../utils/saveError";
import { AuthDialog } from "./AuthDialog";
import { VeganBadgeIcon, VegetarianBadgeIcon, VeganOptionsBadgeIcon } from "./DietIcons";

export function EditRestaurantModal({
  isOpen,
  restaurant: current,
  onClose,
  onSaved,
}: {
  isOpen: boolean;
  restaurant: RestaurantCandidate;
  onClose: () => void;
  onSaved?: (updated: RestaurantCandidate, closed: boolean) => void;
}) {
  const { user } = useAuth();
  const [showAuthDialog, setShowAuthDialog] = useState(false);

  // As it was when the form opened: the page may load a newer copy meanwhile, and the difference
  // between the two is not something this person changed.
  const [restaurant] = useState(current);
  const [name, setName] = useState(restaurant.name || "");
  const [address, setAddress] = useState(restaurant.address || "");
  const [websiteUrl, setWebsiteUrl] = useState(restaurant.websiteUrl || "");
  const [openingHours, setOpeningHours] = useState(restaurant.openingHours || "");
  const shownDiet = getRestaurantDiet(restaurant);
  const initialDiet = shownDiet === "all_vegan" ? "vegan" : shownDiet === "vegetarian" ? "vegetarian" : "veg_friendly";
  const [dietType, setDietType] = useState<"vegan" | "vegetarian" | "veg_friendly">(initialDiet);
  const [permanentlyClosed, setPermanentlyClosed] = useState(false);
  const [notes, setNotes] = useState("");

  const [submitting, setSubmitting] = useState(false);
  const [successMessage, setSuccessMessage] = useState("");
  const [errorMessage, setErrorMessage] = useState("");

  if (!isOpen) return null;

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    if (!user) {
      setShowAuthDialog(true);
      return;
    }

    if (!permanentlyClosed && !name.trim()) {
      setErrorMessage(tx("Restaurant name is required."));
      return;
    }

    // Only what this person changed: the rest may have been corrected by someone else meanwhile.
    const edit: RestaurantEditRequest = {};
    if (permanentlyClosed) {
      edit.permanentlyClosed = true;
    } else {
      if (name.trim() !== (restaurant.name || "")) edit.name = name.trim();
      if (address.trim() !== (restaurant.address || "")) edit.address = address.trim();
      if (websiteUrl.trim() !== (restaurant.websiteUrl || "")) edit.websiteUrl = websiteUrl.trim();
      if (openingHours.trim() !== (restaurant.openingHours || "")) edit.openingHours = openingHours.trim();
      if (dietType !== initialDiet) {
        edit.isVegan = dietType === "vegan";
        edit.isVegetarian = dietType !== "veg_friendly";
      }
    }
    if (Object.keys(edit).length === 0) {
      setErrorMessage(tx("You have not changed anything."));
      return;
    }
    if (notes.trim()) edit.notes = notes.trim();

    setSubmitting(true);
    setErrorMessage("");
    try {
      const saved = await submitRestaurantEdit(restaurant.id, edit);
      setSuccessMessage(
        saved.closed
          ? tx("Saved. It will no longer appear for anyone.")
          : tx("Saved. Everyone will see the change."),
      );
      setTimeout(() => {
        onSaved?.(saved.restaurant, saved.closed);
        onClose();
      }, 1600);
    } catch (error) {
      setErrorMessage(saveErrorText(error));
    } finally {
      setSubmitting(false);
    }
  };

  // Out of the map's panel: its blur filter would trap a fixed dialog inside it, under the header.
  return createPortal(
    <div className="auth-dialog-backdrop" onClick={onClose} role="dialog" aria-modal="true">
      <div
        className="modal-card edit-restaurant-modal"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "520px", width: "94%", maxHeight: "90dvh", overflowY: "auto" }}
      >
        <div className="modal-header">
          <div style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
            <Pencil size={20} className="icon-green" aria-hidden="true" />
            <h2 style={{ fontSize: "var(--fs-lg)", margin: 0 }}>
              {tx("Edit restaurant details")}
            </h2>
          </div>
          <button
            type="button"
            className="modal-close-btn"
            onClick={onClose}
            aria-label={tx("Close")}
          >
            <X size={20} aria-hidden="true" />
          </button>
        </div>

        {/* Auth check: Requires user account */}
        {!user ? (
          <div className="edit-auth-required-box" style={{ padding: "1.5rem 0", textAlign: "center" }}>
            <div
              style={{
                display: "inline-flex",
                padding: "0.8rem",
                borderRadius: "50%",
                background: "rgba(4, 120, 87, 0.1)",
                color: "var(--green)",
                marginBottom: "0.8rem",
              }}
            >
              <Lock size={28} />
            </div>
            <h3 style={{ margin: "0 0 0.5rem" }}>
              {tx("Log in to edit restaurant information")}
            </h3>
            <p
              style={{
                color: "var(--text-secondary)",
                fontSize: "var(--fs-sm)",
                maxWidth: "380px",
                margin: "0 auto 1.2rem",
                lineHeight: 1.5,
              }}
            >
              {tx(
                "To maintain data quality and prevent automated bot spam, you must be signed in to edit details or report closed venues.",
              )}
            </p>
            <button
              type="button"
              className="primary-button"
              onClick={() => setShowAuthDialog(true)}
              style={{ padding: "0.65rem 1.4rem", margin: "0 auto" }}
            >
              {tx("Log in / Sign up")}
            </button>

            <AuthDialog
              isOpen={showAuthDialog}
              title={tx("Sign in to edit this place")}
              subtitle={tx("Your corrections help the whole community.")}
              onClose={() => setShowAuthDialog(false)}
              onSuccess={() => setShowAuthDialog(false)}
            />
          </div>
        ) : (
          <form onSubmit={handleSubmit} className="edit-restaurant-form" style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
            <p style={{ margin: 0, fontSize: "var(--fs-sm)", color: "var(--text-secondary)" }}>
              {tx("Your changes are for everyone. You can make up to 20 a day.")}
            </p>

            {errorMessage && (
              <div className="error-banner" role="alert" style={{ display: "flex", alignItems: "center", gap: "0.5rem" }}>
                <AlertCircle size={16} />
                <span>{errorMessage}</span>
              </div>
            )}

            {successMessage && (
              <div
                role="status"
                style={{
                  display: "flex",
                  alignItems: "center",
                  gap: "0.5rem",
                  padding: "0.75rem 1rem",
                  background: "rgba(4, 120, 87, 0.12)",
                  color: "var(--green)",
                  borderRadius: "var(--r)",
                  fontWeight: 500,
                }}
              >
                <CheckCircle size={18} />
                <span>{successMessage}</span>
              </div>
            )}

            {/* Permanent closure toggle */}
            <div
              style={{
                padding: "0.8rem",
                borderRadius: "var(--r)",
                border: `1.5px solid ${permanentlyClosed ? "var(--red-line)" : "var(--line)"}`,
                background: permanentlyClosed ? "rgba(244, 63, 94, 0.08)" : "var(--bg-card)",
                transition: "all 0.15s ease",
              }}
            >
              <label style={{ display: "flex", alignItems: "flex-start", gap: "0.6rem", cursor: "pointer" }}>
                <input
                  type="checkbox"
                  checked={permanentlyClosed}
                  onChange={(e) => setPermanentlyClosed(e.target.checked)}
                  style={{ marginTop: "0.2rem", width: "18px", height: "18px", accentColor: "#e11d48" }}
                />
                <div>
                  <div style={{ display: "flex", alignItems: "center", gap: "0.4rem", fontWeight: 600, color: permanentlyClosed ? "var(--red)" : "var(--text)" }}>
                    <Ban size={16} />
                    <span>{tx("This restaurant is permanently closed")}</span>
                  </div>
                  <p style={{ margin: "0.2rem 0 0", fontSize: "var(--fs-xs)", color: "var(--text-secondary)" }}>
                    {tx("It will disappear from the map and the search for everyone.")}
                  </p>
                </div>
              </label>
            </div>

            {/* Standard editable fields (only relevant if not marked closed) */}
            {!permanentlyClosed && (
              <>
                <div className="form-group">
                  <label htmlFor="edit-rest-name" style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 500, marginBottom: "0.3rem" }}>
                    {tx("Restaurant name")}
                  </label>
                  <input
                    id="edit-rest-name"
                    type="text"
                    className="text-input"
                    value={name}
                    onChange={(e) => setName(e.target.value)}
                    required
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="edit-rest-address" style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 500, marginBottom: "0.3rem" }}>
                    {tx("Full address (street and number)")}
                  </label>
                  <input
                    id="edit-rest-address"
                    type="text"
                    className="text-input"
                    value={address}
                    onChange={(e) => setAddress(e.target.value)}
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="edit-rest-website" style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 500, marginBottom: "0.3rem" }}>
                    {tx("Website / Instagram")}
                  </label>
                  <input
                    id="edit-rest-website"
                    type="url"
                    className="text-input"
                    value={websiteUrl}
                    onChange={(e) => setWebsiteUrl(e.target.value)}
                    placeholder="https://..."
                  />
                </div>

                <div className="form-group">
                  <label htmlFor="edit-rest-hours" style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 500, marginBottom: "0.3rem" }}>
                    {tx("Opening hours (e.g. Mo-Sa 13:00-16:00, 20:00-23:00)")}
                  </label>
                  <input
                    id="edit-rest-hours"
                    type="text"
                    className="text-input"
                    value={openingHours}
                    onChange={(e) => setOpeningHours(e.target.value)}
                  />
                </div>

                {/* Diet Classification */}
                <div className="form-group">
                  <label style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 500, marginBottom: "0.4rem" }}>
                    {tx("Dietary classification")}
                  </label>
                  <div style={{ display: "flex", gap: "0.5rem", flexWrap: "wrap" }}>
                    <button
                      type="button"
                      className={`filter-pill ${dietType === "vegan" ? "active" : ""}`}
                      onClick={() => setDietType("vegan")}
                      style={{ flex: 1, minWidth: "120px", justifyContent: "center" }}
                    >
                      <VeganBadgeIcon size={16} />
                      <span>{tx("100% Vegan")}</span>
                    </button>
                    <button
                      type="button"
                      className={`filter-pill ${dietType === "vegetarian" ? "active" : ""}`}
                      onClick={() => setDietType("vegetarian")}
                      style={{ flex: 1, minWidth: "120px", justifyContent: "center" }}
                    >
                      <VegetarianBadgeIcon size={16} />
                      <span>{tx("Vegetarian")}</span>
                    </button>
                    <button
                      type="button"
                      className={`filter-pill ${dietType === "veg_friendly" ? "active" : ""}`}
                      onClick={() => setDietType("veg_friendly")}
                      style={{ flex: 1, minWidth: "120px", justifyContent: "center" }}
                    >
                      <VeganOptionsBadgeIcon size={15} />
                      <span>{tx("Veg-friendly")}</span>
                    </button>
                  </div>
                </div>
              </>
            )}

            {/* Notes / Reason */}
            <div className="form-group">
              <label htmlFor="edit-rest-notes" style={{ display: "block", fontSize: "var(--fs-sm)", fontWeight: 500, marginBottom: "0.3rem" }}>
                {tx("Source or notes for this correction (optional)")}
              </label>
              <textarea
                id="edit-rest-notes"
                className="text-input"
                rows={2}
                value={notes}
                onChange={(e) => setNotes(e.target.value)}
                placeholder={tx("e.g. Official Instagram post, personal visit on weekend, etc.")}
                style={{ resize: "vertical" }}
              />
            </div>

            {/* Action buttons */}
            <div style={{ display: "flex", gap: "0.6rem", marginTop: "0.5rem" }}>
              <button
                type="button"
                className="secondary-button"
                onClick={onClose}
                disabled={submitting}
                style={{ flex: 1 }}
              >
                {tx("Cancel")}
              </button>
              <button
                type="submit"
                className="primary-button"
                disabled={submitting || Boolean(successMessage)}
                style={{ flex: 1 }}
              >
                {submitting ? (
                  <>
                    <Loader2 size={16} className="spin" />
                    <span>{tx("Saving…")}</span>
                  </>
                ) : (
                  <span>{permanentlyClosed ? tx("Report closed venue") : tx("Save changes")}</span>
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
