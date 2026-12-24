/**
 * @file AddRestaurantModal.tsx
 * @description Modal dialog allowing users to quickly register missing restaurants.
 * The API locates the address and adds it for everyone, so it needs an account.
 */

import { useEffect, useRef, useState, type FormEvent } from "react";
import { LoaderCircle, PlusCircle, Utensils, X } from "lucide-react";
import type { RestaurantCandidate } from "@vegan-tools/domain";
import { createCustomRestaurant } from "../api";
import { useAuth } from "../auth";
import { tx } from "../i18n";
import { saveErrorText } from "../utils/saveError";
import { useDialog } from "../utils/dialog";
import { AuthDialog } from "./AuthDialog";

interface AddRestaurantModalProps {
  isOpen: boolean;
  onClose: () => void;
  initialName?: string;
  onRestaurantCreated: (restaurant: RestaurantCandidate) => void;
}

export function AddRestaurantModal({
  isOpen,
  onClose,
  initialName = "",
  onRestaurantCreated,
}: AddRestaurantModalProps) {
  const { user } = useAuth();
  const signedInRef = useRef(false);
  const [name, setName] = useState(initialName);
  const [address, setAddress] = useState("");
  const [websiteUrl, setWebsiteUrl] = useState("");
  const [submitting, setSubmitting] = useState(false);
  const [errorMessage, setErrorMessage] = useState("");

  useEffect(() => {
    if (isOpen) {
      setName(initialName);
      setAddress("");
      setWebsiteUrl("");
      setErrorMessage("");
      setSubmitting(false);
    }
  }, [isOpen, initialName]);

  const dialogRef = useDialog(isOpen && Boolean(user), onClose);

  if (!isOpen) return null;
  if (!user) {
    return (
      <AuthDialog
        isOpen
        title={tx("Sign in to add a restaurant")}
        subtitle={tx("Your corrections help the whole community.")}
        // It also closes itself after signing in, and then the form takes its place.
        onSuccess={() => {
          signedInRef.current = true;
        }}
        onClose={() => {
          if (!signedInRef.current) onClose();
          signedInRef.current = false;
        }}
      />
    );
  }

  const handleSubmit = async (e: FormEvent) => {
    e.preventDefault();
    const trimmedName = name.trim();
    if (!trimmedName || !address.trim()) return;

    let normalizedWebsite = websiteUrl.trim();
    if (normalizedWebsite && !/^https?:\/\//i.test(normalizedWebsite)) {
      normalizedWebsite = `https://${normalizedWebsite}`;
    }

    setSubmitting(true);
    setErrorMessage("");

    try {
      const candidate = await createCustomRestaurant({
        name: trimmedName,
        address: address.trim(),
        websiteUrl: normalizedWebsite || undefined,
      });

      onRestaurantCreated(candidate);
      onClose();
    } catch (error) {
      setErrorMessage(saveErrorText(error));
    } finally {
      setSubmitting(false);
    }
  };

  return (
    <div
      className="auth-dialog-backdrop"
      onClick={onClose}
      ref={dialogRef}
      tabIndex={-1}
      role="dialog"
      aria-modal="true"
      aria-labelledby="add-restaurant-title"
    >
      <div
        className="auth-dialog-modal add-restaurant-modal-card"
        onClick={(e) => e.stopPropagation()}
        style={{ maxWidth: "460px", width: "100%" }}
      >
        <button
          type="button"
          className="auth-dialog-close-btn"
          onClick={onClose}
          aria-label={tx("Close")}
        >
          <X size={20} aria-hidden="true" />
        </button>

        <header className="auth-dialog-header" style={{ marginBottom: "1.2rem", textAlign: "center" }}>
          <div
            className="auth-dialog-leaf-badge"
            style={{
              width: "48px",
              height: "48px",
              borderRadius: "50%",
              background: "#ecfdf5",
              color: "var(--green, #047857)",
              display: "flex",
              alignItems: "center",
              justifyContent: "center",
              margin: "0 auto 0.75rem",
            }}
          >
            <Utensils size={24} aria-hidden="true" />
          </div>
          <h2 id="add-restaurant-title" style={{ fontSize: "1.35rem", margin: "0 0 0.4rem", fontWeight: 700 }}>
            {tx("Add restaurant")}
          </h2>
          <p className="auth-dialog-subtitle" style={{ fontSize: "0.88rem", margin: 0, color: "var(--muted)" }}>
            {tx("Everyone will see it on the map. Write the street, the number and the town so that we can locate it.")}
          </p>
        </header>

        {errorMessage && (
          <div className="sidebar-error error-banner" role="alert" style={{ marginBottom: "1rem" }}>
            {errorMessage}
          </div>
        )}

        <form onSubmit={handleSubmit} style={{ display: "flex", flexDirection: "column", gap: "1rem" }}>
          <div>
            <label
              htmlFor="add-restaurant-name"
              style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}
            >
              {tx("Restaurant name")} *
            </label>
            <input
              id="add-restaurant-name"
              type="text"
              value={name}
              onChange={(e) => setName(e.target.value)}
              placeholder="Ex: El noi d'Alcoi"
              required
              autoFocus
              style={{
                width: "100%",
                padding: "0.65rem 0.85rem",
                borderRadius: "8px",
                border: "1px solid var(--line, #cbd5e1)",
                fontSize: "0.95rem",
                background: "var(--bg, #fff)",
                color: "var(--text, #1e293b)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="add-restaurant-address"
              style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}
            >
              {tx("Address or street")} *
            </label>
            <input
              id="add-restaurant-address"
              type="text"
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              required
              placeholder="Ex: Carrer de Castellnou, 37, Barcelona"
              style={{
                width: "100%",
                padding: "0.65rem 0.85rem",
                borderRadius: "8px",
                border: "1px solid var(--line, #cbd5e1)",
                fontSize: "0.95rem",
                background: "var(--bg, #fff)",
                color: "var(--text, #1e293b)",
              }}
            />
          </div>

          <div>
            <label
              htmlFor="add-restaurant-website"
              style={{ display: "block", fontSize: "0.85rem", fontWeight: 600, marginBottom: "0.35rem" }}
            >
              {tx("Website or menu link (optional)")}
            </label>
            <input
              id="add-restaurant-website"
              type="text"
              inputMode="url"
              value={websiteUrl}
              onChange={(e) => setWebsiteUrl(e.target.value)}
              placeholder="Ex: https://elnoidalcoi.com"
              style={{
                width: "100%",
                padding: "0.65rem 0.85rem",
                borderRadius: "8px",
                border: "1px solid var(--line, #cbd5e1)",
                fontSize: "0.95rem",
                background: "var(--bg, #fff)",
                color: "var(--text, #1e293b)",
              }}
            />
          </div>

          <div style={{ display: "flex", gap: "0.75rem", marginTop: "0.5rem" }}>
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
              disabled={submitting}
              style={{ flex: 1, justifyContent: "center" }}
            >
              {tx("Cancel")}
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={submitting || !name.trim() || !address.trim()}
              style={{ flex: 1.5, justifyContent: "center" }}
            >
              {submitting ? (
                <>
                  <LoaderCircle size={16} className="spin" aria-hidden="true" />
                  <span>{tx("Adding restaurant...")}</span>
                </>
              ) : (
                <>
                  <PlusCircle size={16} aria-hidden="true" />
                  <span>{tx("Add and find menu")}</span>
                </>
              )}
            </button>
          </div>
        </form>
      </div>
    </div>
  );
}
