// @vitest-environment jsdom
import { afterEach, describe, expect, it } from "vitest";
import { cleanup, render } from "@testing-library/react";
import { setLanguage } from "../i18n";
import { VerdictBadge, VerdictReason } from "./VerdictBadge";

describe("the band of a scan result", () => {
  afterEach(cleanup);

  it("says that vegetarian food is not vegan, and the reason says that it is vegetarian", () => {
    setLanguage("ca");
    const band = render(<VerdictBadge banner verdict="vegetarian" />).container;
    expect(band.textContent).toBe("No vegà");
    const reason = render(<VerdictReason verdict="vegetarian">Conté llet.</VerdictReason>).container;
    expect(reason.textContent).toBe("Vegetarià. Conté llet.");
  });

  it("does not call clothing or cosmetics vegetarian", () => {
    const reason = render(<VerdictReason verdict="vegetarian" context="general">Llana.</VerdictReason>).container;
    expect(reason.textContent).toBe("Llana.");
  });
});
