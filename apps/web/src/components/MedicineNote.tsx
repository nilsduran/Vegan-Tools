import type { DietVerdict } from "@vegan-tools/domain";
import { tx, useLanguage } from "../i18n";

/** Leaflets and medicine boxes list their «excipients»; food and supplements hardly ever use the word. */
const LISTS_EXCIPIENTS = /excipient|eccipient|hilfsstoff/i;

/** Under a medicine that is not vegan: health comes first (issue 52). */
export function MedicineNote({ text, verdict }: { text?: string; verdict: DietVerdict }) {
  useLanguage(); // re-renders when the language changes
  if (verdict === "vegan" || verdict === "probably_vegan" || !LISTS_EXCIPIENTS.test(text ?? "")) return null;
  return (
    <p className="inline-note">
      {tx("If this is a medicine: veganism means “as far as possible and practicable”, and your health comes first. Don't stop taking it without talking to your doctor or pharmacist.")}
    </p>
  );
}
