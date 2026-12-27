/** «How do you identify?»: the same three answers in the settings and in the welcome. */
import { Check } from "lucide-react";
import { tx } from "../i18n";
import type { LifestyleIdentity } from "../lifestyle";
import { RestaurantBadgeIcon, VeganBadgeIcon, VegetarianBadgeIcon } from "./DietIcons";
import "./LifestyleChoice.css";

const OPTIONS: Array<{ id: LifestyleIdentity; label: string; detail: string; Icon: typeof VeganBadgeIcon }> = [
  { id: "vegan", label: "Vegan", detail: "100% plant-based", Icon: VeganBadgeIcon },
  { id: "vegetarian", label: "Vegetarian", detail: "No meat or fish", Icon: VegetarianBadgeIcon },
  { id: "non-veg", label: "Non Veg", detail: "Keen to try it", Icon: RestaurantBadgeIcon },
];

interface LifestyleChoiceProps {
  value: LifestyleIdentity;
  onChange: (value: LifestyleIdentity) => void;
  /** The id of the question. */
  labelledBy: string;
  /** One under the other, with a line about each. */
  isLarge?: boolean;
}

export function LifestyleChoice({ value, onChange, labelledBy, isLarge = false }: LifestyleChoiceProps) {
  return (
    <div className={isLarge ? "lifestyle is-large" : "lifestyle"} role="group" aria-labelledby={labelledBy}>
      {OPTIONS.map(({ id, label, detail, Icon }) => (
        <button key={id} type="button" className={`lifestyle-${id}`} aria-pressed={value === id} onClick={() => onChange(id)}>
          <i><Icon size={26} /></i>
          <span>
            <b>{tx(label)}</b>
            {isLarge && <small>{tx(detail)}</small>}
          </span>
          {value === id && <Check className="lifestyle-check" size={22} strokeWidth={3} aria-hidden="true" />}
        </button>
      ))}
    </div>
  );
}
