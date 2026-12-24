import type { ReactNode } from "react";
import type { DietVerdict } from "@vegan-tools/domain";
import { CircleHelp, CircleX, Leaf, SearchCheck, Sprout } from "lucide-react";
import { t, tx } from "../i18n";
import "../result.css";

const TAG: Record<DietVerdict, string> = {
  vegan: "",
  probably_vegan: "",
  vegetarian: "diet-tag--vegetarian",
  probably_vegetarian: "diet-tag--vegetarian",
  non_vegetarian: "diet-tag--not-vegan",
  unknown: "diet-tag--unknown",
};

/**
 * "diet" speaks of food (vegetarian, non-vegetarian); "general" is for clothing,
 * cosmetics or activities, where only vegan or not vegan makes sense.
 */
export function VerdictBadge({
  verdict,
  context = "diet",
  banner = false,
}: {
  verdict: DietVerdict;
  context?: "diet" | "general";
  /** The answer to a scan: a full-width band at the top of the result, above the photo. */
  banner?: boolean;
}) {
  const values = {
    vegan: { label: t("vegan"), Icon: Leaf },
    probably_vegan: { label: t("probablyVegan"), Icon: SearchCheck },
    vegetarian: { label: context === "diet" ? t("vegetarian") : tx("Not vegan"), Icon: context === "diet" ? Sprout : CircleX },
    // Outside food, "probably vegetarian" means an ingredient's origin is unconfirmed (glycerin, stearic acid).
    probably_vegetarian: { label: context === "diet" ? t("probablyVegetarian") : tx("Doubtful"), Icon: SearchCheck },
    non_vegetarian: { label: context === "diet" ? t("nonVegetarian") : tx("Not vegan"), Icon: CircleX },
    unknown: { label: t("unknown"), Icon: CircleHelp },
  };
  if (banner) {
    // The band answers "is it vegan?": vegetarian food is not, and the reason below says that it is vegetarian.
    const { label, Icon } = verdict === "vegetarian" ? { label: tx("Not vegan"), Icon: CircleX } : values[verdict];
    return (
      <span className={`verdict verdict--banner verdict-${verdict}${label.length > 12 ? " verdict--long" : ""}`}>
        <Icon aria-hidden="true" />{label}
      </span>
    );
  }
  const { label, Icon } = values[verdict];
  return <span className={`verdict verdict-${verdict} diet-tag ${TAG[verdict]}`}><Icon size={17} aria-hidden="true" />{label}</span>;
}

/** Why the verdict is what it is. Under a red band, food that is vegetarian says so first. */
export function VerdictReason({ verdict, context = "diet", children }: {
  verdict: DietVerdict;
  context?: "diet" | "general";
  children?: ReactNode;
}) {
  const vegetarian = verdict === "vegetarian" && context === "diet";
  if (!vegetarian && !children) return null;
  return (
    <p className="result-reason">
      {vegetarian && <><mark className="verdict-mark">{t("vegetarian")}</mark>{children ? ". " : ""}</>}
      {children}
    </p>
  );
}
