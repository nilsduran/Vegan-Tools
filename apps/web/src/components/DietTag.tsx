import { tx } from "../i18n";
import type { RestaurantDiet } from "@vegan-tools/domain";
import { VeganBadgeIcon, VegetarianBadgeIcon, VegFriendlyBadgeIcon } from "./DietIcons";

/** How vegan a place is, in the colours of its pin. */
export function DietTag({ diet }: { diet: RestaurantDiet }) {
  if (diet === "all_vegan") {
    return <span className="diet-tag"><VeganBadgeIcon size={18} />{tx("100% Vegan")}</span>;
  }
  if (diet === "vegetarian") {
    return <span className="diet-tag diet-tag--vegetarian"><VegetarianBadgeIcon size={18} />{tx("Vegetarian")}</span>;
  }
  return <span className="diet-tag diet-tag--mixed"><VegFriendlyBadgeIcon size={17} />{tx("Veg-friendly")}</span>;
}
