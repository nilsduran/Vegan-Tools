/** One of a few cards: how the person identifies, what a place serves or what a dish is. */
import type { DietVerdict } from "@vegan-tools/domain";
import { Check, CircleHelp, CircleX, type LucideIcon } from "lucide-react";
import { tx } from "../i18n";
import type { LifestyleIdentity } from "../lifestyle";
import { RestaurantBadgeIcon, VeganBadgeIcon, VegetarianBadgeIcon } from "./DietIcons";
import "./choice.css";

export interface ChoiceOption<T extends string> {
  id: T;
  label: string;
  /** Only when they are large. */
  detail?: string;
  Icon: typeof VeganBadgeIcon | LucideIcon;
  tone: "vegan" | "vegetarian" | "mixed" | "no" | "unknown";
}

interface ChoiceProps<T extends string> {
  options: ChoiceOption<T>[];
  value: T | undefined;
  onChange: (value: T) => void;
  /** The id of the question. */
  labelledBy: string;
  /** One under the other, with a line about each. */
  isLarge?: boolean;
}

export function Choice<T extends string>({ options, value, onChange, labelledBy, isLarge = false }: ChoiceProps<T>) {
  return (
    <div className={isLarge ? "choice is-large" : "choice"} role="group" aria-labelledby={labelledBy}>
      {options.map(({ id, label, detail, Icon, tone }) => (
        <button key={id} type="button" className={`tone-${tone}`} aria-pressed={value === id} onClick={() => onChange(id)}>
          <i><Icon size={26} aria-hidden="true" /></i>
          <span>
            <b>{tx(label)}</b>
            {isLarge && detail && <small>{tx(detail)}</small>}
          </span>
          {value === id && <Check className="choice-check" size={22} strokeWidth={3} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}

/** «What is it?»: the answers for a dish or a product. */
export const VERDICTS: ChoiceOption<DietVerdict>[] = [
  { id: "vegan", label: "Vegan", Icon: VeganBadgeIcon, tone: "vegan" },
  { id: "vegetarian", label: "Vegetarian", Icon: VegetarianBadgeIcon, tone: "vegetarian" },
  { id: "non_vegetarian", label: "Not vegan", Icon: CircleX, tone: "no" },
  { id: "unknown", label: "Unknown", Icon: CircleHelp, tone: "unknown" },
];

/** «How do you identify?»: the same three answers in the settings and in the welcome. */
export const LIFESTYLES: ChoiceOption<LifestyleIdentity>[] = [
  { id: "vegan", label: "Vegan", detail: "100% plant-based", Icon: VeganBadgeIcon, tone: "vegan" },
  { id: "vegetarian", label: "Vegetarian", detail: "No meat or fish", Icon: VegetarianBadgeIcon, tone: "vegetarian" },
  { id: "non-veg", label: "Non Veg", detail: "Keen to try it", Icon: RestaurantBadgeIcon, tone: "mixed" },
];
