// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { languageForBrowser, setLanguage, t, tx, type CatalanPhraseKey, type TranslationKey } from "./i18n.js";

describe("language of a first visit", () => {
  it.each<[string[], "ca" | "en"]>([
    [["ca"], "ca"],
    [["ca-ES", "es"], "ca"],
    [["en-GB", "en", "ca"], "ca"],
    [["es-ES", "es", "en"], "ca"],
    [["en-US", "es"], "en"],
    [["fr-FR", "fr"], "en"],
    [[""], "en"],
  ])("%j -> %s", (browser, expected) => {
    expect(languageForBrowser(browser)).toBe(expected);
  });
});

describe("I18n Translation Integrity & Completeness", () => {
  it("provides non-empty Catalan translations for all base dictionary keys", () => {
    setLanguage("ca");
    const testKeys: TranslationKey[] = [
      "brand",
      "tagline",
      "home",
      "menus",
      "scanner",
      "recipes",
      "openMenu",
      "openScanner",
      "openRecipes",
      "menusSummary",
      "scannerSummary",
      "recipesSummary",
      "uploadTitle",
      "uploadBody",
      "reviewing",
      "publish",
      "addDish",
      "remove",
      "source",
      "why",
      "scanPrompt",
      "manualCode",
      "lookUp",
      "unknown",
      "vegan",
      "probablyVegan",
      "vegetarian",
      "probablyVegetarian",
      "nonVegetarian",
      "all",
      "includeModifications",
      "editHint",
    ];

    for (const key of testKeys) {
      const translated = t(key);
      expect(translated, `Missing Catalan translation for key "${key}"`).toBeTruthy();
      expect(typeof translated).toBe("string");
      expect(translated.trim().length).toBeGreaterThan(0);
    }
  });

  it("translates critical UI phrases into Catalan without falling back to English", () => {
    setLanguage("ca");
    const criticalPhrases: CatalanPhraseKey[] = [
      "What is it?",
      "Can they adapt it?",
      "To vegan",
      "To vegetarian",
      "Explain it",
      "Cancel",
      "Save correction",
      "Correct the dish",
      "Correct dish",
      "Close",
      "Community notes",
      "Community note",
      "Save notes",
      "Edit the note for other vegans",
      "Add a note for other vegans",
      "Edit notes",
      "Restaurant menu",
      "Menu",
      "My location",
      "Search this area",
      "Show map",
      "Hide map",
      "Recenter map",
      "Locate me",
      "Explore map",
      "Diet filter",
      "Show adaptable",
      "Search for a restaurant",
      "Selected restaurant",
      "Change",
    ];

    for (const phrase of criticalPhrases) {
      const translated = tx(phrase);
      expect(translated, `Translation for phrase "${phrase}" was empty`).toBeTruthy();
      expect(translated, `Phrase "${phrase}" was not translated and fell back to English`).not.toBe(phrase);
    }
  });

  it("returns English when the language is set to English", () => {
    setLanguage("en");
    expect(tx("What is it?")).toBe("What is it?");
    expect(tx("Can they adapt it?")).toBe("Can they adapt it?");
    expect(tx("Correct the dish")).toBe("Correct the dish");
    expect(t("vegan")).toBe("Vegan");
  });
});
