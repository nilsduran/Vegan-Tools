// @vitest-environment jsdom
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { RestaurantCandidate } from "@vegan-tools/domain";
import * as api from "../api";
import * as auth from "../auth";
import { PlaceForm } from "./PlaceForm";

const bar: RestaurantCandidate = {
  id: "node-1",
  name: "Bar Pepet",
  address: "Carrer Major, 1, Barcelona",
  latitude: 41.4,
  longitude: 2.17,
  mapUrl: "https://www.openstreetmap.org/node/1",
  provider: "openstreetmap",
  websiteUrl: "http://barpepet.example",
};

const signIn = (user: unknown) =>
  vi.spyOn(auth, "useAuth").mockReturnValue({ user, token: user ? "token" : null } as ReturnType<typeof auth.useAuth>);
const apiError = (code: string, message: string) => Object.assign(new Error(message), { code });

beforeEach(() => {
  localStorage.clear();
  signIn({ id: "ana", email: "ana@example.com", name: "Ana" });
});
afterEach(() => {
  cleanup();
  vi.restoreAllMocks();
});

describe("correcting a place", () => {
  const open = () => {
    const onSaved = vi.fn();
    render(<PlaceForm place={bar} onClose={vi.fn()} onSaved={onSaved} />);
    return { onSaved, user: userEvent.setup() };
  };

  it("sends only what changed, and says it is saved when the API has saved it", async () => {
    let save = (_: { closed: boolean; restaurant: RestaurantCandidate }) => {};
    const submit = vi.spyOn(api, "submitRestaurantEdit").mockReturnValue(new Promise((resolve) => { save = resolve; }));
    const { user, onSaved } = open();
    await user.type(screen.getByLabelText(/Opening hours/), "Mo-Su 13:00-16:00");
    await user.click(screen.getByRole("button", { name: "Save changes" }));

    expect(submit).toHaveBeenCalledWith("node-1", { openingHours: "Mo-Su 13:00-16:00" });
    expect(screen.queryByRole("status")).toBeNull();

    const restaurant = { ...bar, openingHours: "Mo-Su 13:00-16:00" };
    save({ closed: false, restaurant });
    expect((await screen.findByRole("status")).textContent).toContain("Everyone will see the change");
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith(restaurant, false), { timeout: 3_000 });
  });

  it("shows why it was not saved, and keeps nothing", async () => {
    const limit = "You have reached the limit of 20 changes a day. Please try again tomorrow.";
    vi.spyOn(api, "submitRestaurantEdit")
      .mockRejectedValueOnce(apiError("DAILY_LIMIT", limit))
      .mockRejectedValueOnce(new TypeError("Failed to fetch"));
    const { user, onSaved } = open();
    await user.click(screen.getByRole("switch"));
    await user.click(screen.getByRole("button", { name: "Report closed venue" }));
    expect((await screen.findByRole("alert")).textContent).toBe(limit);

    await user.click(screen.getByRole("button", { name: "Report closed venue" }));
    await vi.waitFor(() => expect(screen.getByRole("alert").textContent).toContain("Your change was not saved"));
    expect(screen.queryByRole("status")).toBeNull();
    expect(onSaved).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);
  });

  it("does not send what changed by itself while the form was open", async () => {
    const submit = vi.spyOn(api, "submitRestaurantEdit").mockResolvedValue({ closed: false, restaurant: bar });
    const form = (restaurant: RestaurantCandidate) => <PlaceForm place={restaurant} onClose={vi.fn()} />;
    const { rerender } = render(form({ ...bar, isVegan: true }));
    rerender(form({ ...bar, name: "Bar Pepeta", isVegan: false, isVegetarian: false }));
    const user = userEvent.setup();
    await user.type(screen.getByLabelText(/Opening hours/), "24/7");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(submit).toHaveBeenCalledWith("node-1", { openingHours: "24/7" });
  });

  it("tells the page what was saved, also when the form is closed before the answer", async () => {
    let save = (_: { closed: boolean; restaurant: RestaurantCandidate }) => {};
    vi.spyOn(api, "submitRestaurantEdit").mockReturnValue(new Promise((resolve) => { save = resolve; }));
    const onSaved = vi.fn();
    const { unmount } = render(<PlaceForm place={{ ...bar, isVegan: true }} onClose={vi.fn()} onSaved={onSaved} />);
    const user = userEvent.setup();
    await user.click(screen.getByRole("button", { name: "Mixed menu" }));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    unmount();
    save({ closed: false, restaurant: bar });
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith(bar, false));
  });

  it("takes an Instagram name, and refuses what is not a link", async () => {
    const submit = vi.spyOn(api, "submitRestaurantEdit").mockResolvedValue({ closed: false, restaurant: bar });
    const { user } = open();
    const link = screen.getByLabelText("Website or Instagram");
    await user.clear(link);
    await user.type(link, "barpepet");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert").textContent).toMatch(/whole link/);
    expect(submit).not.toHaveBeenCalled();
    await user.clear(link);
    await user.type(link, "@bar.pepet");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(submit).toHaveBeenCalledWith("node-1", { websiteUrl: "https://www.instagram.com/bar.pepet/" });
  });

  it("sends the hours in one format, however they are written, and refuses what it does not understand", async () => {
    const submit = vi.spyOn(api, "submitRestaurantEdit").mockResolvedValue({ closed: false, restaurant: bar });
    render(<PlaceForm place={{ ...bar, openingHours: "Mo-Fr 13:00-16:00; Su off" }} onClose={vi.fn()} />);
    const user = userEvent.setup();
    const hours = screen.getByLabelText<HTMLInputElement>(/Opening hours/);
    expect(hours.value).toBe("Mon–Fri: 13:00–16:00; Sun: closed");
    await user.clear(hours);
    await user.type(hours, "Dl-Dv al migdia");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert").textContent).toMatch(/do not understand these opening hours/);
    expect(submit).not.toHaveBeenCalled();
    await user.clear(hours);
    await user.type(hours, "Dl-Dv 13.00-16.00 i 20.00-23.00");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(submit).toHaveBeenCalledWith("node-1", { openingHours: "Mo-Fr 13:00-16:00, 20:00-23:00" });
  });

  it("removes the hours when they are left empty", async () => {
    const submit = vi.spyOn(api, "submitRestaurantEdit").mockResolvedValue({ closed: false, restaurant: bar });
    render(<PlaceForm place={{ ...bar, openingHours: "només amb reserva" }} onClose={vi.fn()} />);
    const user = userEvent.setup();
    await user.clear(screen.getByLabelText(/Opening hours/));
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(submit).toHaveBeenCalledWith("node-1", { openingHours: "" });
  });

  it("does not send anything when nothing changed", async () => {
    const submit = vi.spyOn(api, "submitRestaurantEdit");
    const { user } = open();
    await user.type(screen.getByLabelText(/How do you know/), "I was there");
    await user.click(screen.getByRole("button", { name: "Save changes" }));
    expect(screen.getByRole("alert").textContent).toBe("You have not changed anything.");
    expect(submit).not.toHaveBeenCalled();
  });
});

describe("adding a place", () => {
  const open = () => {
    const onSaved = vi.fn();
    render(<PlaceForm onClose={vi.fn()} initialName="Bar Nou" onSaved={onSaved} />);
    return { onSaved, user: userEvent.setup() };
  };

  it("asks for an account first", () => {
    signIn(null);
    open();
    expect(screen.getByRole("heading", { name: "Sign in to add a restaurant" })).toBeDefined();
    expect(screen.queryByLabelText("Address")).toBeNull();
  });

  it("does not invent a restaurant when the API could not add it", async () => {
    const reason = "This address is not on the map. Check the street, the number and the town.";
    vi.spyOn(api, "createCustomRestaurant").mockRejectedValueOnce(apiError("ADDRESS_NOT_FOUND", reason)).mockResolvedValueOnce(bar);
    const { user, onSaved } = open();
    await user.type(screen.getByLabelText("Address"), "Carrer Inventat, 1");
    await user.click(screen.getByRole("button", { name: "Add it" }));
    expect((await screen.findByRole("alert")).textContent).toBe(reason);
    expect(onSaved).not.toHaveBeenCalled();
    expect(localStorage).toHaveLength(0);

    await user.click(screen.getByRole("button", { name: "Add it" }));
    await vi.waitFor(() => expect(onSaved).toHaveBeenCalledWith(bar, false));
  });
});
