import { useState } from "react";
import type { DietVerdict, ProductCorrection, ProductResult } from "@vegan-tools/domain";
import { X } from "lucide-react";
import { correctProductVerdict } from "../api";
import { tx } from "../i18n";
import { useDialog } from "../utils/dialog";
import { saveErrorText } from "../utils/saveError";
import { Choice, VERDICTS } from "./Choice";
import "./DishCorrectionDialog.css";

/** Correcting what a barcode's result says, for everyone. It is mounted only while it is open. */
export function ProductCorrectionDialog({
  product,
  reason,
  context,
  onClose,
  onSaved,
}: {
  product: ProductResult;
  /** The current reason, as the page shows it. */
  reason: string;
  /** Only what is eaten can be vegetarian. */
  context: "diet" | "general";
  onClose: () => void;
  onSaved: (correction: ProductCorrection) => void;
}) {
  const [verdict, setVerdict] = useState<DietVerdict>(product.verdict);
  const [note, setNote] = useState(reason);
  const [isSubmitting, setIsSubmitting] = useState(false);
  const [isSaved, setIsSaved] = useState(false);
  const [error, setError] = useState("");
  const dialogRef = useDialog(true, onClose);

  const chooseVerdict = (next: DietVerdict) => {
    // The old reason explains the old verdict: "Contains milk" must not stay under "Vegan".
    if (note === reason && next !== product.verdict) setNote("");
    setVerdict(next);
  };

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setIsSubmitting(true);
    setError("");
    try {
      onSaved(await correctProductVerdict(product.gtin, { verdict, rawNote: note }));
      setIsSaved(true);
    } catch (error) {
      setError(saveErrorText(error));
    } finally {
      setIsSubmitting(false);
    }
  };

  return (
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop dish-backdrop" role="dialog" aria-modal="true" aria-labelledby="product-correction-title">
      <div className="sheet">
        <div className="sheet-head">
          <div>
            <h2 id="product-correction-title">{tx("Correct the product")}</h2>
            <p>{product.productName ?? product.gtin}</p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="sheet-form">
          {!isSaved && (
            <div className="sheet-body dish-correction">
              <h3 id="product-correction-verdict">{tx("What is it?")}</h3>
              <Choice
                options={context === "diet" ? VERDICTS : VERDICTS.filter(({ id }) => id !== "vegetarian")}
                value={verdict}
                onChange={chooseVerdict}
                labelledBy="product-correction-verdict"
              />
              <label className="field">
                <span>{tx("Explain it")}</span>
                <textarea
                  rows={3}
                  maxLength={1_000}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={tx("The label says it contains milk powder…")}
                />
              </label>
            </div>
          )}

          <div className="sheet-actions">
            {error && <p className="sheet-alert" role="alert">{error}</p>}
            {isSaved ? (
              <>
                <p className="sheet-notice" role="status">{tx("Saved. Everyone will see the change.")}</p>
                <button type="button" className="primary-button is-wide" onClick={onClose}>{tx("Close")}</button>
              </>
            ) : (
              <>
                <button type="button" className="secondary-button" onClick={onClose} disabled={isSubmitting}>{tx("Cancel")}</button>
                <button type="submit" className="primary-button" disabled={isSubmitting}>{isSubmitting ? tx("Saving…") : tx("Save correction")}</button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
