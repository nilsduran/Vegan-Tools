import { setLanguage, useLanguage } from "../i18n";
import { FlagCatalonia, FlagUK } from "./FlagIcons";

/** The two languages of the app, each one with its own name. */
export function LanguageChoice({ labelledBy }: { labelledBy: string }) {
  const language = useLanguage();
  return (
    <div className="segmented" role="group" aria-labelledby={labelledBy}>
      <button type="button" lang="en" aria-pressed={language === "en"} onClick={() => setLanguage("en")}>
        <FlagUK width={24} height={16} />English
      </button>
      <button type="button" lang="ca" aria-pressed={language === "ca"} onClick={() => setLanguage("ca")}>
        <FlagCatalonia width={24} height={16} />Català
      </button>
    </div>
  );
}
