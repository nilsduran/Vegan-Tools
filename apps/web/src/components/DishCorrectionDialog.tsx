import { useEffect, useState } from "react";
import type { DietVerdict, MenuItem } from "@vegan-tools/domain";
import { LoaderCircle, Pencil, X, Check } from "lucide-react";
import { t, tx, useLanguage } from "../i18n";
import { localizeGeneratedText } from "../generated-i18n";
import { submitDishFeedback } from "../api";
import { useAuth } from "../auth";
import { useDialog } from "../utils/dialog";
import { saveErrorText } from "../utils/saveError";

export function DishCorrectionDialog({
  item,
  menuId,
  token,
  restaurantId,
  isOpen,
  onClose,
  onSuccess,
}: {
  item: MenuItem;
  menuId: string;
  token?: string;
  /** Whose menu it is. Without it, only this copy of the menu can be corrected. */
  restaurantId?: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedItem: MenuItem) => void;
}) {
  const language = useLanguage();
  const { user } = useAuth();
  const [verdict, setVerdict] = useState<DietVerdict>(item.verdict);
  const [targetModification, setTargetModification] = useState<
    "vegan" | "vegetarian" | "none"
  >(item.modifiableTo ?? (item.modifications[0]?.target || "none"));
  const [rawNote, setRawNote] = useState(
    language === "ca"
      ? (item.reasonCa?.trim() || localizeGeneratedText(item.reason || "", "ca"))
      : (item.reason || ""),
  );
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");
  const [saved, setSaved] = useState<{ item: MenuItem; shared: boolean }>();

  useEffect(() => {
    setVerdict(item.verdict);
    setTargetModification(
      item.modifiableTo ?? (item.modifications[0]?.target || "none"),
    );
    setRawNote(
      language === "ca"
        ? (item.reasonCa?.trim() || localizeGeneratedText(item.reason || "", "ca"))
        : (item.reason || ""),
    );
    setError("");
  }, [item, isOpen, language]);

  // The menu changes when this closes, so that the dialog can first say who sees the correction.
  const close = () => {
    if (saved) onSuccess(saved.item);
    onClose();
  };
  const dialogRef = useDialog(isOpen, close);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      const response = await submitDishFeedback(
        menuId,
        item.id,
        {
          verdict,
          rawNote,
          targetModification:
            targetModification === "none" ? undefined : targetModification,
          restaurantId,
        },
        token,
      );
      setSaved({ item: response.updatedDish, shared: response.shared });
    } catch (error) {
      setError(saveErrorText(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={dialogRef} tabIndex={-1} className="modal-overlay" role="dialog" aria-modal="true" aria-labelledby="dish-correction-title">
      <div className="modal-card">
        <header className="modal-header">
          <div>
            <span className="modal-eyebrow">{tx("Dish correction")}</span>
            <h2 id="dish-correction-title">{language === "ca" && item.nameCa ? item.nameCa : item.name}</h2>
          </div>
          <button
            type="button"
            className="icon-button"
            onClick={close}
            aria-label={tx("Close")}
          >
            <X />
          </button>
        </header>

        {saved ? (
          <div className="modal-form">
            <p role="status">
              {saved.shared
                ? tx("Saved. Everyone will see the change.")
                : tx("Saved only in your copy of this menu.")}
            </p>
            <footer className="modal-footer">
              <button type="button" className="primary-button" onClick={close}>
                {tx("Close")}
              </button>
            </footer>
          </div>
        ) : (
        <form onSubmit={handleSubmit} className="modal-form">
          {restaurantId && (
            <p style={{ margin: 0, fontSize: "var(--fs-sm)", color: "var(--text-secondary)" }}>
              {user
                ? tx("Your changes are for everyone. You can make up to 20 a day.")
                : tx("Sign in so that everyone sees your correction.")}
            </p>
          )}
          <div className="form-group">
            <label htmlFor="dish-correction-verdict">{tx("Dietary verdict")}</label>
            <select
              id="dish-correction-verdict"
              value={verdict}
              onChange={(e) => setVerdict(e.target.value as DietVerdict)}
            >
              <option value="vegan">{t("vegan")}</option>
              <option value="probably_vegan">{t("probablyVegan")}</option>
              <option value="vegetarian">{t("vegetarian")}</option>
              <option value="probably_vegetarian">{t("probablyVegetarian")}</option>
              <option value="non_vegetarian">{tx("Carnist")}</option>
              <option value="unknown">{t("unknown")}</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="dish-correction-adaptation">{tx("Practical adaptation")}</label>
            <select
              id="dish-correction-adaptation"
              value={targetModification}
              onChange={(e) =>
                setTargetModification(
                  e.target.value as "vegan" | "vegetarian" | "none",
                )
              }
            >
              <option value="none">{tx("No adaptation")}</option>
              <option value="vegan">{tx("Adaptable to vegan")}</option>
              <option value="vegetarian">{tx("Adaptable to vegetarian")}</option>
            </select>
          </div>

          <div className="form-group">
            <label htmlFor="dish-correction-note">
              {tx("Explanation or notes")}
              <small>
                {language === "ca"
                  ? "Escriu en qualsevol idioma i sense preocupar-te per les faltes; la IA polirà el text i el traduirà bilingüe."
                  : "Type in any language; AI will fix typos and generate clean Catalan and English notes."}
              </small>
            </label>
            <textarea
              id="dish-correction-note"
              rows={3}
              value={rawNote}
              onChange={(e) => setRawNote(e.target.value)}
              placeholder={
                language === "ca"
                  ? "Ex: la pasta fresca porta ou, o demanar sense la salsa de formatge..."
                  : "e.g. fresh pasta contains egg, or ask without cheese sauce..."
              }
            />
          </div>

          {error && <div className="error-banner" role="alert">{error}</div>}

          <footer className="modal-footer">
            <button
              type="button"
              className="secondary-button"
              onClick={onClose}
              disabled={isSubmitting}
            >
              {tx("Cancel")}
            </button>
            <button
              type="submit"
              className="primary-button"
              disabled={isSubmitting}
            >
              {isSubmitting ? <LoaderCircle className="spin" /> : <Check />}
              {isSubmitting
                ? (language === "ca" ? "Desant i traduint…" : "Saving & translating…")
                : tx("Save correction")}
            </button>
          </footer>
        </form>
        )}
      </div>
    </div>
  );
}
