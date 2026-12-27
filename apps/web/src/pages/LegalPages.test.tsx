// @vitest-environment jsdom
import { render, screen, cleanup } from "@testing-library/react";
import { describe, expect, it, afterEach } from "vitest";
import { MemoryRouter } from "react-router-dom";
import { legalHtml, PRIVACY } from "../legal/privacy-text";
import { PrivacyPage } from "./PrivacyPage";
import { TermsPage } from "./TermsPage";

describe("Legal Pages", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders the privacy policy", () => {
    render(
      <MemoryRouter>
        <PrivacyPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1 })).toBeDefined();
    expect(screen.getByRole("heading", { name: PRIVACY.en.sections[0]!.heading })).toBeDefined();
    expect(screen.getAllByText(/GDPR|RGPD/i).length).toBeGreaterThan(0);
  });

  it("has the same policy in both languages, also without JavaScript", () => {
    const shape = (language: "ca" | "en") => PRIVACY[language].sections.map(({ paragraphs, items }) => [paragraphs?.length, items?.length]);
    expect(shape("ca")).toEqual(shape("en"));
    for (const language of ["ca", "en"] as const) {
      const text = new DOMParser().parseFromString(legalHtml(PRIVACY[language]), "text/html").body.textContent!;
      for (const { heading, paragraphs = [], items = [] } of PRIVACY[language].sections) {
        for (const part of [heading, ...paragraphs, ...items]) expect(text).toContain(part);
      }
    }
  });

  it("renders TermsPage content, Safe Space policy, and medical disclaimer", () => {
    render(
      <MemoryRouter>
        <TermsPage />
      </MemoryRouter>
    );

    expect(screen.getByRole("heading", { level: 1 })).toBeDefined();
    expect(screen.getAllByText(/Safe Space|Espai Segur/i).length).toBeGreaterThan(0);
    expect(screen.getAllByText(/Allergen|al·lèrgens/i).length).toBeGreaterThan(0);
  });
});
