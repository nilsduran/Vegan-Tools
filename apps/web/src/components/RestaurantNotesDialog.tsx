import { useState } from "react";
import { X } from "lucide-react";
import { tx } from "../i18n";
import { updateRestaurantNotes } from "../api";
import type { MenuDraft } from "@vegan-tools/domain";
import { useDialog } from "../utils/dialog";
import { saveErrorText } from "../utils/saveError";

export function RestaurantNotesDialog({
  menuId,
  token,
  currentNotes,
  isOpen,
  onClose,
  onSuccess,
}: {
  menuId: string;
  token?: string;
  currentNotes?: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedMenu: MenuDraft) => void;
}) {
  const [rawNotes, setRawNotes] = useState(currentNotes || "");
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [error, setError] = useState("");

  const dialogRef = useDialog(isOpen, onClose);

  if (!isOpen) return null;

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    setIsSubmitting(true);
    setError("");

    try {
      const updated = await updateRestaurantNotes(menuId, rawNotes, token);
      onSuccess(updated);
      onClose();
    } catch (err) {
      setError(saveErrorText(err));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop" role="dialog" aria-modal="true" aria-labelledby="restaurant-notes-title">
      <div className="sheet">
        <div className="sheet-head">
          <h2 id="restaurant-notes-title">{tx("Community notes")}</h2>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>
        <form onSubmit={(event) => void handleSubmit(event)} className="sheet-form">
          <div className="sheet-body">
            <label className="field">
              <span>{tx("Notes that apply to the whole venue")}</span>
              <textarea rows={4} value={rawNotes} onChange={(event) => setRawNotes(event.target.value)} placeholder={tx("They fry everything in the same oil, all the fresh pasta has egg…")} />
            </label>
          </div>
          <div className="sheet-actions">
            {error && <p className="sheet-alert" role="alert">{error}</p>}
            <button type="button" className="secondary-button" onClick={onClose} disabled={isSubmitting}>{tx("Cancel")}</button>
            <button type="submit" className="primary-button" disabled={isSubmitting}>{isSubmitting ? tx("Saving…") : tx("Save notes")}</button>
          </div>
        </form>
      </div>
    </div>
  );
}
