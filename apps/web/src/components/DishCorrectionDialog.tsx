import { useEffect, useState } from "react";
import type { DietVerdict, MenuItem } from "@vegan-tools/domain";
import { CircleHelp, CircleX, X } from "lucide-react";
import { tx, useLanguage } from "../i18n";
import { localizeGeneratedText } from "../generated-i18n";
import { submitDishFeedback } from "../api";
import { useAuth } from "../auth";
import { useDialog } from "../utils/dialog";
import { saveErrorText } from "../utils/saveError";
import { Choice, type ChoiceOption } from "./Choice";
import { VeganBadgeIcon, VegetarianBadgeIcon } from "./DietIcons";
import "./DishCorrectionDialog.css";

const VERDICTS: ChoiceOption<DietVerdict>[] = [
  { id: "vegan", label: "Vegan", Icon: VeganBadgeIcon, tone: "vegan" },
  { id: "vegetarian", label: "Vegetarian", Icon: VegetarianBadgeIcon, tone: "vegetarian" },
  { id: "non_vegetarian", label: "Not vegan", Icon: CircleX, tone: "no" },
  { id: "unknown", label: "Unknown", Icon: CircleHelp, tone: "unknown" },
];

type Adaptation = "none" | "vegan" | "vegetarian";
const ADAPTATIONS: Record<Adaptation, string> = { none: "No", vegan: "To vegan", vegetarian: "To vegetarian" };

/** What a dish can become: a vegan one, nothing else. */
const adaptationsOf = (verdict: DietVerdict): Adaptation[] =>
  verdict === "vegan" || verdict === "probably_vegan"
    ? ["none"]
    : verdict === "vegetarian" || verdict === "probably_vegetarian"
      ? ["none", "vegan"]
      : ["none", "vegan", "vegetarian"];

export function DishCorrectionDialog({
  item,
  menuId,
  token,
  restaurantId,
  isOpen,
  onClose,
  onSuccess,
  onReport,
}: {
  item: MenuItem;
  menuId: string;
  token?: string;
  /** Whose menu it is. Without it, only this copy of the menu can be corrected. */
  restaurantId?: string;
  isOpen: boolean;
  onClose: () => void;
  onSuccess: (updatedItem: MenuItem) => void;
  /** Opens the report instead, for whoever has no account or does not know the right answer. */
  onReport?: () => void;
}) {
  const language = useLanguage();
  const { user } = useAuth();
  const [verdict, setVerdict] = useState<DietVerdict>(item.verdict);
  const [targetModification, setTargetModification] = useState<Adaptation>(item.modifiableTo ?? (item.modifications[0]?.target || "none"));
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

  // «Probably» is what a reading says: it stays as it was, with no answer marked, until the person chooses one.
  const adaptations = adaptationsOf(verdict);
  const adaptation = adaptations.includes(targetModification) ? targetModification : "none";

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
            adaptation === "none" ? undefined : adaptation,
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
    <div ref={dialogRef} tabIndex={-1} className="sheet-backdrop dish-backdrop" role="dialog" aria-modal="true" aria-labelledby="dish-correction-title">
      <div className="sheet">
        <div className="sheet-head">
          <div>
            <h2 id="dish-correction-title">{tx("Correct the dish")}</h2>
            <p>{[language === "ca" && item.nameCa ? item.nameCa : item.name, item.price].filter(Boolean).join(" · ")}</p>
          </div>
          <button type="button" className="sheet-close" onClick={close} aria-label={tx("Close")}>
            <X size={24} aria-hidden="true" />
          </button>
        </div>

        <form onSubmit={(event) => void handleSubmit(event)} className="sheet-form">
          <div className="sheet-body dish-correction">
            <h3 id="dish-correction-verdict">{tx("What is it?")}</h3>
            <Choice options={VERDICTS} value={verdict} onChange={setVerdict} labelledBy="dish-correction-verdict" />

            {adaptations.length > 1 && (
              <>
                <h3 id="dish-correction-adaptation">{tx("Can they adapt it?")}</h3>
                <div className="chips" role="group" aria-labelledby="dish-correction-adaptation">
                  {adaptations.map((target) => (
                    <button key={target} type="button" className={`filter-pill ${adaptation === target ? "active" : ""}`} aria-pressed={adaptation === target} onClick={() => setTargetModification(target)}>
                      {tx(ADAPTATIONS[target])}
                    </button>
                  ))}
                </div>
              </>
            )}

            <label className="field">
              <span>{tx("Explain it")}</span>
              <textarea
                rows={3}
                value={rawNote}
                onChange={(event) => setRawNote(event.target.value)}
                placeholder={tx("The fresh pasta has egg, ask for it without cheese…")}
              />
            </label>
          </div>

          <div className="sheet-actions">
            {error && <p className="sheet-alert" role="alert">{error}</p>}
            {saved ? (
              <p className="sheet-notice" role="status">
                {saved.shared ? tx("Saved. Everyone will see the change.") : tx("Saved only in your copy of this menu.")}
              </p>
            ) : (
              restaurantId && !user && <p className="sheet-notice">{tx("Sign in so that everyone sees your correction.")}</p>
            )}
            {saved ? (
              <button type="button" className="primary-button is-wide" onClick={close}>{tx("Close")}</button>
            ) : (
              <>
                <button type="button" className="secondary-button" onClick={onClose} disabled={isSubmitting}>{tx("Cancel")}</button>
                <button type="submit" className="primary-button" disabled={isSubmitting}>{isSubmitting ? tx("Saving…") : tx("Save correction")}</button>
                {onReport && (
                  <button type="button" className="text-button is-wide" onClick={onReport} disabled={isSubmitting}>
                    {tx("Not sure, or no account? Report the mistake")}
                  </button>
                )}
              </>
            )}
          </div>
        </form>
      </div>
    </div>
  );
}
