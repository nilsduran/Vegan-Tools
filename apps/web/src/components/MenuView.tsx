/**
 * @file MenuView.tsx
 * @description Comprehensive menu display component.
 * Renders categorized menu items with dietary badges (vegan, vegetarian, adaptable),
 * price tags, allergen warnings, ingredient rationale, and dish correction / feedback triggers.
 */

import { useMemo, useState } from "react";
import {
  informativeMenuReason,
  menuDisplayText,
  visibleMenuDescription,
  type DietVerdict,
  type MenuDraft,
  type MenuItem,
  type MenuItemModification,
} from "@vegan-tools/domain";
import {
  BookOpen,
  CircleHelp,
  CircleX,
  ExternalLink,
  Info,
  Leaf,
  LoaderCircle,
  MessageSquareWarning,
  Pencil,
  RefreshCw,
  Sprout,
  Upload,
  Wrench,
} from "lucide-react";
import { t, tx, useLanguage } from "../i18n";
import { useAnnouncement } from "../utils/announce";
import type { Language } from "../i18n";
import { localizeGeneratedText } from "../generated-i18n";
import { useDishHearts } from "../dish-hearts";
import { DishHeartButton } from "./DishHeartButton";
import { reanalyzeMenuDraft, resolveApiUrl, sourcePdfPageUrl } from "../api";
import { isPresentableMenuSource } from "../menu-source";
import { menuFreshness } from "../utils/freshness";
import { displayItemDescription, displayItemName } from "../utils/menuText";
import { DishCorrectionDialog } from "./DishCorrectionDialog";
import { DishReportDialog } from "./DishReportDialog";
import { RestaurantNotesDialog } from "./RestaurantNotesDialog";

import { useLifestyle } from "../lifestyle";
import "../carta.css";

type DietFilter = "vegan" | "vegetarian" | "non_vegan";
type Modification = { target: "vegan" | "vegetarian"; note: string; noteCa?: string; suggested?: boolean };

function verdictGroup(verdict: DietVerdict): DietFilter | "unknown" {
  if (verdict === "vegan" || verdict === "probably_vegan") return "vegan";
  if (verdict === "vegetarian" || verdict === "probably_vegetarian") {
    return "vegetarian";
  }
  if (verdict === "non_vegetarian") return "non_vegan";
  return "unknown";
}

const GROUP_TAG = {
  vegan: { className: "", Icon: Leaf },
  vegetarian: { className: "diet-tag--vegetarian", Icon: Sprout },
  non_vegan: { className: "diet-tag--not-vegan", Icon: CircleX },
  unknown: { className: "diet-tag--unknown", Icon: CircleHelp },
};

function verdictLabel(verdict: DietVerdict) {
  if (verdict === "probably_vegan") return t("probablyVegan");
  if (verdict === "probably_vegetarian") return t("probablyVegetarian");
  if (verdict === "non_vegetarian") return tx("Non-vegan");
  return t(verdict);
}

function itemModifications(item: MenuItem): Modification[] {
  // A suggestion only holds while the dish has no meat or fish, whatever changed its verdict later.
  const modifications = (item.modifications || []).filter(
    (entry) => entry.note.trim() && (!entry.suggested || verdictGroup(item.verdict) === "vegetarian"),
  );
  if (
    item.modificationNote?.trim() &&
    item.modifiableTo &&
    !modifications.some((entry) => entry.target === item.modifiableTo)
  ) {
    modifications.push({
      target: item.modifiableTo,
      note: item.modificationNote.trim(),
      noteCa: item.modificationNoteCa?.trim(),
    });
  }
  return modifications;
}

function descriptionFromReason(reason: string) {
  const trimmed = reason.trim();
  const looksLikeIngredientText =
    (trimmed.match(/,/g)?.length ?? 0) >= 2 &&
    !/\b(classif|verdict|vegan|vegetarian|non[- ]vegetarian|animal|unclear|incomplete|unknown)\b/i
      .test(trimmed);
  return looksLikeIngredientText ? trimmed : "";
}

function localizedMenuText(value: string, language: Language) {
  return localizeGeneratedText(value, language);
}

function displaySectionName(section: { name: string; nameCa?: string }, language: Language) {
  return language === "ca" && section.nameCa?.trim()
    ? section.nameCa.trim()
    : localizedMenuText(section.name, language);
}

function displaySectionNote(section: { note?: string; noteCa?: string }, language: Language) {
  return (language === "ca" && section.noteCa?.trim()) || section.note?.trim();
}

function displayItemReason(item: MenuItem, fallbackReason: string, language: Language) {
  if (language === "ca" && item.reasonCa?.trim()) {
    return item.reasonCa.trim();
  }
  return localizeGeneratedText(fallbackReason, language);
}

function displayModificationNote(mod: Modification, language: Language) {
  if (language === "ca" && mod.noteCa?.trim()) {
    return mod.noteCa.trim();
  }
  return localizeGeneratedText(mod.note, language);
}

function matchesSelection(
  item: MenuItem,
  selectedDiets: Set<DietFilter>,
  allSelected: boolean,
  showAdaptable: boolean,
) {
  if (allSelected) return true;
  if (selectedDiets.has(verdictGroup(item.verdict) as DietFilter)) return true;
  if (!showAdaptable) return false;
  return itemModifications(item).some((entry) => selectedDiets.has(entry.target));
}

/** "Sense mozzarella" -> "Vegà sense mozzarella?" */
function suggestionText(mod: Modification, language: Language) {
  const change = displayModificationNote(mod, language);
  return `${tx("Vegan")} ${change.charAt(0).toLocaleLowerCase()}${change.slice(1)}?`;
}

/** 0: as listed, 1: the menu says that it can be adapted, 2: our suggestion. */
function adaptationRank(item: MenuItem, selectedDiets: Set<DietFilter>) {
  if (selectedDiets.has(verdictGroup(item.verdict) as DietFilter)) return 0;
  return itemModifications(item).every((entry) => entry.suggested) ? 2 : 1;
}

export function MenuView({
  menu,
  onSourceReference,
  restaurantId,
  onUpdateMenu,
  onEditSources,
  onRefreshFromSource,
  isRefreshing = false,
  refreshNotice,
  showTitle = true,
}: {
  menu: MenuDraft;
  onSourceReference?: (item: MenuItem) => void;
  /** Whose menu it is, so that corrections reach everyone. */
  restaurantId?: string;
  onUpdateMenu?: (updated: MenuDraft) => void;
  onEditSources?: () => void;
  /** Looks at the restaurant's website again, to see whether the menu has changed. */
  onRefreshFromSource?: () => void;
  isRefreshing?: boolean;
  /** What came of the last look. */
  refreshNotice?: string;
  /** Off when the page already shows the restaurant's name above the menu. */
  showTitle?: boolean;
}) {
  const language = useLanguage();
  // Only the menu of a known restaurant: a scanned one belongs to nobody.
  const hearts = useDishHearts(restaurantId);
  const shownDate = menu.sourceCheckedAt || menu.sourceCapturedAt;
  const freshness = menuFreshness(shownDate, language);
  const dateLabel = menu.sourceCheckedAt ? tx("Menu checked on") : tx("Menu read on");
  const { lifestyle } = useLifestyle();
  const [selectedDiets, setSelectedDiets] = useState<Set<DietFilter>>(() => {
    if (lifestyle === "vegetarian") {
      return new Set(["vegan", "vegetarian"]);
    }
    return new Set(["vegan"]);
  });
  // The dishes are still arriving (or stopped halfway): the vegan ones are not confirmed yet.
  const reading = menu.status === "processing";
  const interrupted = menu.status === "failed" && menu.sections.length > 0;
  const unfinished = reading || interrupted;
  // Who has watched the menu being read keeps seeing every dish: nothing disappears at the end.
  const [allSelected, setAllSelected] = useState(unfinished);
  const [showAdaptable, setShowAdaptable] = useState(true);
  const [openReasons, setOpenReasons] = useState<Set<string>>(new Set());
  const [editingItem, setEditingItem] = useState<MenuItem | null>(null);
  const [reportedItem, setReportedItem] = useState<MenuItem | null>(null);
  const [isEditingNotes, setIsEditingNotes] = useState(false);
  const [isReanalyzing, setIsReanalyzing] = useState(false);
  const [reanalyzeError, setReanalyzeError] = useState<string | null>(null);

  const handleReanalyze = async () => {
    if (!menu.id) return;
    setIsReanalyzing(true);
    setReanalyzeError(null);
    try {
      const updated = await reanalyzeMenuDraft(menu.id, menu.editToken, { highAccuracy: true });
      onUpdateMenu?.(updated);
    } catch (err) {
      setReanalyzeError(err instanceof Error ? err.message : tx("Reanalysis failed."));
    } finally {
      setIsReanalyzing(false);
    }
  };

  const allItems = useMemo(
    () => menu.sections.flatMap((section) => section.items),
    [menu.sections],
  );
  const nativeCounts = useMemo(
    () => ({
      vegan: allItems.filter((item) => verdictGroup(item.verdict) === "vegan").length,
      vegetarian: allItems.filter((item) => verdictGroup(item.verdict) === "vegetarian").length,
      non_vegan: allItems.filter((item) => verdictGroup(item.verdict) === "non_vegan").length,
    }),
    [allItems],
  );
  const adaptableCounts = useMemo(
    () => ({
      vegan: allItems.filter((item) =>
        verdictGroup(item.verdict) !== "vegan" &&
        itemModifications(item).some((entry) => entry.target === "vegan")
      ).length,
      vegetarian: allItems.filter((item) =>
        verdictGroup(item.verdict) !== "vegetarian" &&
        itemModifications(item).some((entry) => entry.target === "vegetarian")
      ).length,
      non_vegan: 0,
    }),
    [allItems],
  );
  const sections = useMemo(
    () =>
      menu.sections
        .map((section) => ({
          ...section,
          items: section.items.filter((item) =>
            matchesSelection(item, selectedDiets, allSelected, showAdaptable)
          ),
        }))
        .filter((section) => section.items.length > 0),
    [allSelected, menu.sections, selectedDiets, showAdaptable],
  );
  const shownCount = sections.reduce((total, section) => total + section.items.length, 0);
  const presentableSources = menu.sourceFiles.filter((source) =>
    isPresentableMenuSource(source.mimeType)
  );
  const savedPdf = presentableSources.find(
    (source) => source.mimeType === "application/pdf",
  );

  const dishesSoFar = language === "ca"
    ? `Llegint la carta: ${allItems.length} ${allItems.length === 1 ? "plat" : "plats"} fins ara`
    : `Reading the menu: ${allItems.length} ${allItems.length === 1 ? "dish" : "dishes"} so far`;
  const stageText = menu.stage === "finding"
    ? tx("Looking for the menu…")
    : menu.stage === "checking"
      ? tx("Checking the vegan dishes…")
      : tx("Reading the dishes…");
  const [watched] = useState(reading);
  useAnnouncement(
    reading
      ? stageText
      : watched && !interrupted
        ? (language === "ca" ? `Carta completa: ${allItems.length} plats` : `Whole menu read: ${allItems.length} dishes`)
        : undefined,
  );

  const toggleDiet = (diet: DietFilter) => {
    setAllSelected(false);
    setSelectedDiets((current) => {
      if (allSelected) return new Set([diet]);
      const next = new Set(current);
      if (next.has(diet)) next.delete(diet);
      else next.add(diet);
      return next;
    });
  };

  const dietButtons: Array<{
    value: DietFilter;
    label: string;
    Icon: typeof Leaf;
  }> = [
    { value: "vegan", label: t("vegan"), Icon: Leaf },
    { value: "vegetarian", label: t("vegetarian"), Icon: Sprout },
    { value: "non_vegan", label: tx("Non-vegan"), Icon: CircleX },
  ];

  const communityNotes = language === "ca" && menu.communityNotesCa?.trim()
    ? menu.communityNotesCa.trim()
    : menu.communityNotes?.trim();

  const handleDishSuccess = (updatedItem: MenuItem) => {
    const updatedSections = menu.sections.map((section) => ({
      ...section,
      items: section.items.map((item) => (item.id === updatedItem.id ? updatedItem : item)),
    }));
    const updatedMenu = { ...menu, sections: updatedSections };
    onUpdateMenu?.(updatedMenu);
  };

  const handleNotesSuccess = (updatedMenu: MenuDraft) => {
    onUpdateMenu?.(updatedMenu);
  };

  return (
    <div className={reading ? "menu-view menu-view--reading" : "menu-view"}>
      <header className={`public-menu-heading${showTitle ? "" : " public-menu-heading--compact"}`}>
        {showTitle && (
          <h1>{menu.restaurantName || (language === "ca" ? "Carta del restaurant" : "Restaurant menu")}</h1>
        )}
        {freshness && !freshness.stale && (
          <p className="menu-freshness">
            <time dateTime={shownDate}>
              {dateLabel} {freshness.absolute} ({freshness.relative})
            </time>
          </p>
        )}
        {menu.sourceUrl || menu.sourceFiles.length > 0 ? (
          <p className="menu-evidence">
            {menu.sourceUrl ? (
              <>
                {tx("Source:")}{" "}
                <a href={menu.sourceUrl} target="_blank" rel="noreferrer">
                  {tx("the restaurant's website")}
                </a>
                . {tx("Dishes classified automatically from the restaurant's website.")}
              </>
            ) : (
              tx("Dishes classified automatically from a photo or PDF of the menu.")
            )}{" "}
            {!freshness?.stale && tx("Check with the staff when in doubt.")}
          </p>
        ) : (
          menu.sourceLabel && (
            <p className="menu-evidence">
              {tx("Source: the restaurant's menu.")} {!freshness?.stale && tx("Check with the staff when in doubt.")}
            </p>
          )
        )}
        {menu.brandMenu && (
          <p className="menu-evidence" role="note">
            {tx("This is the brand's menu: it may vary from one restaurant to another.")}
          </p>
        )}
        {freshness?.stale && (
          <div className="menu-stale-banner" role="note">
            <p>
              <time dateTime={shownDate}>
                <strong>{dateLabel} {freshness.absolute} ({freshness.relative}).</strong>
              </time>{" "}
              {tx("It may be out of date: check with the staff before ordering.")}
            </p>
          </div>
        )}
        <div className="menu-secondary-actions-bar">
          {menu.sourceUrl && (
            <a
              className="menu-sub-action-link"
              href={menu.sourceUrl}
              target="_blank"
              rel="noreferrer"
            >
              <ExternalLink />
              <span>{tx("Open original website")}</span>
            </a>
          )}
          {presentableSources.map((source, index) => (
            <a
              key={source.url}
              className="menu-sub-action-link"
              href={resolveApiUrl(source.url)}
              target="_blank"
              rel="noreferrer"
            >
              <BookOpen />
              <span>{tx("Open saved original")}{presentableSources.length > 1 ? ` (${index + 1})` : ""}</span>
            </a>
          ))}
          <button
            type="button"
            className="menu-sub-action-button"
            onClick={() => setIsEditingNotes(true)}
            disabled={unfinished}
          >
            <MessageSquareWarning />
            <span>{communityNotes ? tx("Edit the note for other vegans") : tx("Add a note for other vegans")}</span>
          </button>
          {menu.id && menu.sourceFiles && menu.sourceFiles.length > 0 && onUpdateMenu && !unfinished && (
            <button
              type="button"
              className="menu-sub-action-button"
              onClick={() => void handleReanalyze()}
              disabled={isReanalyzing}
            >
              {isReanalyzing ? <LoaderCircle className="spin" /> : <RefreshCw />}
              <span>{isReanalyzing ? tx("Reading the menu…") : tx("Read the menu again")}</span>
            </button>
          )}
          {onRefreshFromSource && !unfinished && (
            <button
              type="button"
              className="menu-sub-action-button"
              onClick={onRefreshFromSource}
              disabled={isRefreshing}
            >
              {isRefreshing ? <LoaderCircle className="spin" /> : <RefreshCw />}
              <span>{isRefreshing ? tx("Updating menu...") : tx("Update menu")}</span>
            </button>
          )}
          {onEditSources && (
            <button
              type="button"
              className="menu-sub-action-button"
              onClick={onEditSources}
            >
              <Pencil />
              <span>{tx("Edit sources / Upload menu")}</span>
            </button>
          )}
        </div>

        {refreshNotice && (
          <p className="menu-evidence" role="status">
            {refreshNotice}
          </p>
        )}

        {reanalyzeError && (
          <div className="error-banner" role="alert">
            {reanalyzeError}
          </div>
        )}

        {communityNotes && (
          <div className="community-notes-banner">
            <div className="community-notes-content">
              <MessageSquareWarning className="notes-icon" />
              <div>
                <strong>{tx("Community note")}:</strong>
                <p>{communityNotes}</p>
              </div>
            </div>
            <button
              type="button"
              className="icon-button"
              onClick={() => setIsEditingNotes(true)}
              aria-label={tx("Edit notes")}
            >
              <Pencil />
            </button>
          </div>
        )}
      </header>

      <nav className="menu-filter-bar" aria-label={tx("Diet filter")}>
        {dietButtons.map(({ value, label, Icon }) => (
          <button
            key={value}
            type="button"
            className={`${selectedDiets.has(value) && !allSelected ? "active " : ""}filter-${value}`}
            aria-pressed={selectedDiets.has(value) && !allSelected}
            disabled={reading}
            onClick={() => toggleDiet(value)}
          >
            <Icon aria-hidden="true" />
            <span>{label}</span>
            <strong
              title={(() => {
                const listed = nativeCounts[value];
                const withAdaptations = listed + adaptableCounts[value];
                if (language === "ca") {
                  return adaptableCounts[value] > 0
                    ? `${listed} tal com surten a la carta; ${withAdaptations} comptant les adaptacions`
                    : `${listed} tal com surten a la carta`;
                }
                return adaptableCounts[value] > 0
                  ? `${listed} as listed; ${withAdaptations} including practical adaptations`
                  : `${listed} as listed`;
              })()}
            >
              {reading ? "…" : nativeCounts[value]}
              {!reading && adaptableCounts[value] > 0 &&
                ` (${nativeCounts[value] + adaptableCounts[value]})`}
            </strong>
          </button>
        ))}
        <button
          type="button"
          className={allSelected ? "active filter-all" : "filter-all"}
          aria-pressed={allSelected}
          disabled={reading}
          onClick={() => {
            setAllSelected(true);
            setSelectedDiets(new Set());
          }}
        >
          <span>{t("all")}</span>
          <strong>{allItems.length}</strong>
        </button>
        <label className="menu-adaptable-toggle">
          <input
            type="checkbox"
            checked={showAdaptable}
            disabled={reading}
            onChange={(event) => setShowAdaptable(event.target.checked)}
          />
          <Wrench />
          {tx("Show adaptable")}
        </label>
      </nav>

      {interrupted && (
        <div className="menu-stale-banner" role="alert">
          <p>
            <strong>{tx("The reading stopped halfway.")}</strong>{" "}
            {tx("Dishes are missing, and the vegan ones could not be checked.")}
          </p>
          {onEditSources && (
            <button type="button" className="menu-sub-action-button" onClick={onEditSources}>
              <Upload />
              <span>{tx("Upload the menu")}</span>
            </button>
          )}
        </div>
      )}

      {reading ? (
        <p className="menu-result-count menu-reading-status">
          <LoaderCircle className="spin" aria-hidden="true" />
          {menu.stage !== "checking" && allItems.length > 0 ? dishesSoFar : stageText}
        </p>
      ) : <p className="menu-result-count" role="status">
        {language === "ca" ? "Es mostren" : "Showing"} <strong>{shownCount}</strong>{" "}
        {language === "ca" ? "de" : "of"} <strong>{allItems.length}</strong>{" "}
        {language === "ca" ? "plats" : "dishes"}
      </p>}

      {showAdaptable && !reading && sections.some((section) => section.items.some((item) => itemModifications(item).some((entry) => entry.suggested && (allSelected || selectedDiets.has(entry.target))))) && (
        <p className="menu-suggestion-legend">
          <CircleHelp aria-hidden="true" />
          {tx("With “?”: the menu doesn't say it. Ask the restaurant.")}
        </p>
      )}

      {sections.length === 0 && !reading && (
        <div className="empty-state">{tx("Select a diet to show matching dishes.")}</div>
      )}

      <div>
        {sections.map((section) => (
          <section key={section.id} className="menu-section">
            <h2>{displaySectionName(section, language)}</h2>
            {displaySectionNote(section, language) && <p className="menu-section-note">{displaySectionNote(section, language)}</p>}
            <div className="menu-dish-list">
              {(allSelected ? section.items : [...section.items].sort((a, b) => adaptationRank(a, selectedDiets) - adaptationRank(b, selectedDiets))).map((item) => {
                const group = verdictGroup(item.verdict);
                const GroupIcon = GROUP_TAG[group].Icon;
                const reasonOpen = openReasons.has(item.id);
                const extractedDescription =
                  item.description.trim() || descriptionFromReason(item.reason);
                const description = visibleMenuDescription({
                  ...item,
                  description: extractedDescription,
                });
                const displayText = menuDisplayText({
                  ...item,
                  description,
                });
                const reason = item.reason.trim();
                const classificationReason =
                  item.checking ? "" : !item.description.trim() && extractedDescription === reason
                    ? informativeMenuReason({ ...item, reason: "" })
                    : informativeMenuReason(item);
                const modifications = itemModifications(item).filter(
                  (entry) => allSelected || selectedDiets.has(entry.target),
                );

                return (
                  <article key={item.id} className={`menu-dish menu-dish-${group}`}>
                    <div className="menu-dish-heading">
                      <h3>{displayItemName(item, displayText.name, language)}</h3>
                      {item.price.trim() && <strong>{item.price}</strong>}
                    </div>

                    {displayText.description && (
                      <p className="menu-dish-description">
                        {displayItemDescription(item, displayText.description, language)}
                      </p>
                    )}

                    <div className="menu-dish-meta">
                      <span className={`menu-diet-label menu-diet-label-${group} diet-tag ${GROUP_TAG[group].className}`}>
                        <GroupIcon size={17} aria-hidden="true" />
                        {!item.checking
                          ? verdictLabel(item.verdict)
                          : reading ? tx("Being checked") : tx("Not checked")}
                      </span>
                      {showAdaptable && modifications.map((entry) => (
                        entry.suggested ? (
                          <span key={entry.target} className="menu-suggestion-pill" title={tx("Not stated on the menu")}>
                            <CircleHelp aria-hidden="true" />{suggestionText(entry, language)}
                          </span>
                        ) : (
                          <span
                            key={entry.target}
                            className={`menu-adaptable-label menu-adaptable-${entry.target}`}
                          >
                            <Wrench />{tx("Adaptable to")} {entry.target === "vegan" ? t("vegan").toLocaleLowerCase() : t("vegetarian").toLocaleLowerCase()}
                          </span>
                        )
                      ))}
                      {item.sourcePage && (
                        onSourceReference ? (
                          <button
                            type="button"
                            className="menu-source-reference menu-source-button"
                            onClick={() => onSourceReference(item)}
                            title={`Open page ${item.sourcePage} in the original menu`}
                          >
                            <BookOpen />{tx("Page")} {item.sourcePage}
                          </button>
                        ) : savedPdf ? (
                          <a
                            className="menu-source-reference menu-source-button"
                            href={sourcePdfPageUrl(savedPdf.url, item.sourcePage)}
                            target="_blank"
                            rel="noreferrer"
                            title={`Open page ${item.sourcePage} in the original menu`}
                          >
                            <BookOpen />{tx("Page")} {item.sourcePage}
                          </a>
                        ) : (
                          <span className="menu-source-reference">
                            <BookOpen />{tx("Page")} {item.sourcePage}
                          </span>
                        )
                      )}
                      <span className="menu-dish-tools">
                        {restaurantId && item.verdict === "vegan" && (
                          <DishHeartButton hearts={hearts} dish={item.name} label={displayItemName(item, displayText.name, language)} />
                        )}
                        <button
                          type="button"
                          className="icon-button"
                          disabled={unfinished}
                          onClick={() => setEditingItem(item)}
                          aria-label={`${tx("Correct dish")}: ${displayItemName(item, displayText.name, language)}`}
                          title={tx("Correct dish or add note")}
                        >
                          <Pencil size={19} aria-hidden="true" />
                        </button>
                      {classificationReason && (
                        <button
                          type="button"
                          className="icon-button"
                          aria-label={`${tx("Show the reason")}: ${displayItemName(item, displayText.name, language)}`}
                          aria-expanded={reasonOpen}
                          onClick={() =>
                            setOpenReasons((current) => {
                              const next = new Set(current);
                              if (next.has(item.id)) next.delete(item.id);
                              else next.add(item.id);
                              return next;
                            })
                          }
                        >
                          <Info size={19} aria-hidden="true" />
                        </button>
                      )}
                      </span>
                    </div>

                    {showAdaptable && modifications.filter((entry) => !entry.suggested).map((entry) => (
                      <p
                        key={entry.target}
                        className={`modification-note modification-note-${entry.target}`}
                      >
                        {displayModificationNote(entry, language)}
                      </p>
                    ))}
                    {reasonOpen && classificationReason && (
                      <p className="menu-reason" role="status">
                        {displayItemReason(item, classificationReason, language)}
                      </p>
                    )}
                  </article>
                );
              })}
            </div>
          </section>
        ))}
        {reading && menu.stage !== "checking" && (
          <div className="menu-dish menu-dish-placeholder" aria-hidden="true"><i /><i /></div>
        )}
      </div>

      {/* Below the list: it appears with the first vegan dish, and nothing may move then. */}
      {restaurantId && allItems.some((item) => item.verdict === "vegan") && (
        <p className="dish-heart-note">{tx("Give a heart to what you really liked. Others see how many there are.")}</p>
      )}
      {hearts.failed && <p className="dish-heart-note" role="status">{tx("The heart could not be saved. Try again.")}</p>}

      {editingItem && (
        <DishCorrectionDialog
          item={editingItem}
          menuId={menu.id}
          restaurantId={restaurantId}
          token={menu.editToken === "public" ? undefined : menu.editToken}
          isOpen={Boolean(editingItem)}
          onClose={() => setEditingItem(null)}
          onSuccess={handleDishSuccess}
          onReport={() => {
            setReportedItem(editingItem);
            setEditingItem(null);
          }}
        />
      )}

      {reportedItem && (
        <DishReportDialog
          item={reportedItem}
          verdictLabel={verdictLabel(reportedItem.verdict)}
          menuId={menu.id}
          restaurantId={restaurantId}
          token={menu.editToken === "public" ? undefined : menu.editToken}
          onClose={() => setReportedItem(null)}
        />
      )}

      {isEditingNotes && (
        <RestaurantNotesDialog
          menuId={menu.id}
          token={menu.editToken === "public" ? undefined : menu.editToken}
          currentNotes={
            language === "ca"
              ? (menu.communityNotesCa || menu.communityNotes)
              : menu.communityNotes
          }
          isOpen={isEditingNotes}
          onClose={() => setIsEditingNotes(false)}
          onSuccess={handleNotesSuccess}
        />
      )}
    </div>
  );
}
