/** What a vegan can eat at a place: some dishes of its menu, on the page of the place. */
import { Link } from "react-router-dom";
import { Utensils } from "lucide-react";
import { menuDisplayText, type MenuDraft, type MenuItem } from "@vegan-tools/domain";
import { useDishHearts } from "../dish-hearts";
import { tx, useLanguage } from "../i18n";
import { menuFreshness } from "../utils/freshness";
import { displayItemDescription, displayItemName } from "../utils/menuText";
import { DishHeartButton } from "./DishHeartButton";

const SHOWN_DISHES = 6;

/** The same dish can be in the menu of the day and in the main one. */
function withoutRepeats(items: MenuItem[]): MenuItem[] {
  const seen = new Set<string>();
  return items.filter((item) => {
    const key = `${item.name.trim().toLowerCase()} ${item.verdict}`;
    return !seen.has(key) && seen.add(key);
  });
}

/**
 * The most liked first. Between equals, one of each section in turn, for them not to be all
 * starters, and those that say what they have before the rest.
 */
export function pickDishes(menu: MenuDraft, hearts: Record<string, number> = {}): MenuItem[] {
  const sections = menu.sections.map((section) => section.items.filter((item) => item.verdict === "vegan"));
  const inTurns: MenuItem[] = [];
  for (let turn = 0; sections.some((items) => turn < items.length); turn++) {
    for (const items of sections) if (items[turn]) inTurns.push(items[turn]!);
  }
  const isDescribed = (item: MenuItem) => Boolean(menuDisplayText(item).description);
  return withoutRepeats([...inTurns.filter(isDescribed), ...inTurns.filter((item) => !isDescribed(item))])
    .sort((a, b) => (hearts[b.name] ?? 0) - (hearts[a.name] ?? 0))
    .slice(0, SHOWN_DISHES);
}

/** `menu` is undefined while it loads, and null when nobody has read it yet. */
export function PlaceMenu({ restaurantId, menu }: { restaurantId: string; menu: MenuDraft | null | undefined }) {
  const language = useLanguage();
  const items = withoutRepeats(menu?.sections.flatMap((section) => section.items) ?? []);
  const veganCount = items.filter((item) => item.verdict === "vegan").length;
  const hearts = useDishHearts(restaurantId);
  const dishes = menu ? pickDishes(menu, hearts.order) : [];
  const shownDate = menu?.sourceCheckedAt || menu?.sourceCapturedAt;
  const freshness = menuFreshness(shownDate, language);

  const summary =
    menu === undefined
      ? undefined
      : menu === null
        ? tx("Its menu has not been read yet.")
        : veganCount === 0
          ? tx("No dish on its menu is surely vegan.")
          : veganCount === items.length
            ? `${veganCount} ${veganCount === 1 ? tx("vegan dish") : tx("vegan dishes")}`
            : `${veganCount} ${veganCount === 1 ? tx("vegan dish") : tx("vegan dishes")} ${tx("out of")} ${items.length}`;

  return (
    <section className="place-menu" aria-labelledby="place-menu-title">
      <header>
        <div>
          <h2 id="place-menu-title">{tx("What you can eat")}</h2>
          {summary && <p>{summary}</p>}
          {freshness && (
            <p>
              <time dateTime={shownDate}>
                {menu?.sourceCheckedAt ? tx("Menu checked on") : tx("Menu read on")} {freshness.absolute} ({freshness.relative})
              </time>
            </p>
          )}
        </div>
        <Link to={`/restaurant/${restaurantId}/menu`} className="primary-button">
          <Utensils size={20} aria-hidden="true" />
          <span>{menu === null ? tx("Find menu") : tx("Whole menu")}</span>
        </Link>
      </header>
      {dishes.length > 0 && (
        <ul>
          {dishes.map((item) => {
            const { name, description } = menuDisplayText(item);
            return (
              <li key={item.id}>
                <h3>{displayItemName(item, name, language)}</h3>
                {item.price.trim() && <strong>{item.price}</strong>}
                {description && <p>{displayItemDescription(item, description, language)}</p>}
                <DishHeartButton hearts={hearts} dish={item.name} label={displayItemName(item, name, language)} />
              </li>
            );
          })}
        </ul>
      )}
      {dishes.length > 0 && <p className="dish-heart-note">{tx("Give a heart to what you really liked. Others see how many there are.")}</p>}
      {hearts.failed && <p className="dish-heart-note" role="status">{tx("The heart could not be saved. Try again.")}</p>}
    </section>
  );
}
