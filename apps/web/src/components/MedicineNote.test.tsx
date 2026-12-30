// @vitest-environment jsdom
import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { MedicineNote } from "./MedicineNote";

afterEach(cleanup);

describe("medicine note (issue 52)", () => {
  const note = () => screen.queryByText(/medicament|medicine/i);

  it("shows under a list with excipients that is not vegan", () => {
    render(<MedicineNote text="Excipients: lactosa, gelatina" verdict="non_vegetarian" />);
    expect(note()).not.toBeNull();
  });

  it("stays away from food and from vegan results", () => {
    render(<MedicineNote text="Sugar, milk" verdict="vegetarian" />);
    render(<MedicineNote text="Excipient: cellulose" verdict="vegan" />);
    expect(note()).toBeNull();
  });
});
