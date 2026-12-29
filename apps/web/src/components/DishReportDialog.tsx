import { useState } from "react";
import type { MenuItem } from "@vegan-tools/domain";
import { X } from "lucide-react";
import { tx, useLanguage } from "../i18n";
import { reportDish } from "../api";
import { useDialog } from "../utils/dialog";
import "./DishCorrectionDialog.css";

/** Says that a dish is wrongly classified. Anyone can, and the menu stays as it is until it is reviewed. */
export function DishReportDialog({
  item,
  verdictLabel,
  menuId,
  restaurantId,
  token,
  onClose,
}: {
  item: MenuItem;
  verdictLabel: string;
  menuId: string;
  restaurantId?: string;
  token?: string;
  onClose: () => void;
}) {
  const language = useLanguage();
  const [note, setNote] = useState("");
  const [state, setState] = useState<"writing" | "sending" | "sent">("writing");
  const [error, setError] = useState("");
  const dialogRef = useDialog(true, onClose);

  const handleSubmit = async (event: React.FormEvent) => {
    event.preventDefault();
    setState("sending");
    setError("");
    try {
      await reportDish(menuId, item.id, { verdict: item.verdict, note, restaurantId }, token);
      setState("sent");
    } catch (failure) {
      const { code, message } = failure as { code?: string; message?: string };
      setError(tx(code && message ? message : "Your report was not sent. Check your connection and try again."));
      setState("writing");
    }
  };

  return (
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop dish-backdrop" role="dialog" aria-modal="true" aria-labelledby="dish-report-title">
      <div className="sheet dish-report">
        <div className="sheet-head">
          <div>
            <h2 id="dish-report-title">{tx("Report a mistake")}</h2>
            <p>{language === "ca" && item.nameCa ? item.nameCa : item.name}</p>
          </div>
          <button type="button" className="sheet-close" onClick={onClose} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="sheet-form">
          {state === "sent" ? (
            <div className="sheet-body dish-report-sent">
              <p role="status">{tx("Report sent. Thank you: we will review it.")}</p>
            </div>
          ) : (
            <div className="sheet-body dish-correction">
              <p>{tx("We show this dish as")} <strong>{verdictLabel}</strong>.</p>
              <label className="field">
                <span>{tx("What is wrong?")}</span>
                <textarea
                  rows={3}
                  maxLength={500}
                  value={note}
                  onChange={(event) => setNote(event.target.value)}
                  placeholder={tx("They told me the batter has egg…")}
                />
              </label>
            </div>
          )}

          <div className="sheet-actions">
            {error && <p className="sheet-alert" role="alert">{error}</p>}
            {state === "sent" ? (
              <button type="button" className="primary-button" onClick={onClose}>{tx("Close")}</button>
            ) : (
              <>
                <p className="sheet-notice">{tx("No account needed, and we do not keep who sends it. We will review it before changing the menu.")}</p>
                <button type="button" className="secondary-button" onClick={onClose} disabled={state === "sending"}>{tx("Cancel")}</button>
                <button type="submit" className="primary-button" disabled={state === "sending"}>{state === "sending" ? tx("Sending…") : tx("Send report")}</button>
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
