import { Check } from "lucide-react";
import { setLanguage, useLanguage } from "../i18n";
import { FlagCatalonia, FlagUK } from "./FlagIcons";
import "./choice.css";

const LANGUAGES = [
  { id: "en", name: "English", Flag: FlagUK },
  { id: "ca", name: "Català", Flag: FlagCatalonia },
] as const;

/** The two languages of the app, each one with its own name. */
export function LanguageChoice({ labelledBy, isLarge = false }: { labelledBy: string; /** One under the other. */ isLarge?: boolean }) {
  const language = useLanguage();
  return (
    <div className={isLarge ? "choice is-large" : "segmented"} role="group" aria-labelledby={labelledBy}>
      {LANGUAGES.map(({ id, name, Flag }) => (
        <button key={id} type="button" lang={id} className={isLarge ? "choice-language" : undefined} aria-pressed={language === id} onClick={() => setLanguage(id)}>
          {isLarge ? <><i><Flag width={42} height={28} /></i><b>{name}</b></> : <><Flag width={24} height={16} />{name}</>}
          {isLarge && language === id && <Check className="choice-check" size={22} strokeWidth={3} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
