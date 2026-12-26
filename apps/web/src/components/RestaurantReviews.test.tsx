// @vitest-environment jsdom
import { describe, expect, it, vi, beforeEach, afterEach } from "vitest";
import { render, screen, fireEvent, cleanup, waitFor } from "@testing-library/react";
import { RestaurantReviews } from "./RestaurantReviews";
import { AuthProvider } from "../auth";
import * as authModule from "../auth";
import { setLanguage } from "../i18n";
import type { RestaurantCandidate } from "@vegan-tools/domain";
import * as api from "../api";
import * as diary from "../utils/diary";
import { saveVisitLog } from "../utils/diary";

const mockRestaurant: RestaurantCandidate = {
  id: "rest-test-1",
  name: "Veggie Garden",
  address: "Carrer dels Àngels 3, Barcelona",
  latitude: 41.383,
  longitude: 2.168,
  mapUrl: "https://maps.example.com",
  provider: "openstreetmap",
};

describe("RestaurantReviews Component", () => {
  beforeEach(() => {
    vi.clearAllMocks();
    setLanguage("ca");
  });

  afterEach(() => {
    cleanup();
  });

  it("renders empty state when there are no reviews", async () => {
    vi.spyOn(api, "getRestaurantReviews").mockResolvedValue({
      reviews: [],
      stats: {
        averageLeaves: 0,
        totalReviews: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    });

    render(
      <AuthProvider>
        <RestaurantReviews restaurant={mockRestaurant} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText(/Aquest restaurant encara no té valoracions/i)).toBeDefined();
    });
    expect(screen.getByRole("button", { name: "Hi he estat" })).toBeDefined();
  });

  it("shows each review with its rating", async () => {
    vi.spyOn(api, "getRestaurantReviews").mockResolvedValue({
      reviews: [
        {
          id: "r-1",
          restaurantId: "rest-test-1",
          userId: "u-1",
          userName: "Clara",
          leavesScore: 5,
          comment: "Menjar increïble i 100% vegetal!",
          createdAt: "2026-08-20T12:00:00Z",
          updatedAt: "2026-08-20T12:00:00Z",
        },
      ],
      stats: {
        averageLeaves: 5.0,
        totalReviews: 1,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 1 },
      },
    });

    render(
      <AuthProvider>
        <RestaurantReviews restaurant={mockRestaurant} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("Clara")).toBeDefined();
      expect(screen.getByText("Menjar increïble i 100% vegetal!")).toBeDefined();
      expect(screen.getByRole("img", { name: "5,0 de 5 fulles" })).toBeDefined();
    });
  });

  it("asks to sign in to log a visit", async () => {
    vi.spyOn(api, "getRestaurantReviews").mockResolvedValue({
      reviews: [],
      stats: {
        averageLeaves: 0,
        totalReviews: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    });

    render(
      <AuthProvider>
        <RestaurantReviews restaurant={mockRestaurant} />
      </AuthProvider>
    );

    fireEvent.click(await screen.findByRole("button", { name: "Hi he estat" }));

    // Modal should now be open in Catalan
    expect(screen.getByRole("dialog", { name: /Inicia sessió per valorar/i })).toBeDefined();
    expect(screen.getByRole("button", { name: /Continua amb Google/i })).toBeDefined();
  });

  describe("starting a review", () => {
    const stats = { averageLeaves: 3, totalReviews: 1, distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 } };
    const mine = {
      id: "rev-1",
      restaurantId: mockRestaurant.id,
      userId: "user-1",
      userName: "@nils",
      leavesScore: 3,
      comment: "Molt bo",
      createdAt: "2026-12-01T00:00:00.000Z",
      updatedAt: "2026-12-01T00:00:00.000Z",
    };
    const open = async (reviews: (typeof mine)[]) => {
      vi.spyOn(api, "getRestaurantReviews").mockResolvedValue({ reviews, stats });
      render(<RestaurantReviews restaurant={mockRestaurant} />);
      if (reviews.length > 0) await screen.findByRole("button", { name: /Les teves visites/ });
    };
    const visit = { userId: "user-1", restaurantId: mockRestaurant.id, restaurantName: mockRestaurant.name };
    const openVisits = async () => {
      fireEvent.click(await screen.findByRole("button", { name: /Les teves visites/ }));
      await screen.findByRole("dialog");
    };
    const logAnother = async () => {
      await openVisits();
      fireEvent.click(screen.getByRole("button", { name: "Apunta una altra visita" }));
    };
    const dialogRating = () => screen.getByRole("slider", { name: "Puntuació" }).getAttribute("aria-valuenow");
    const dialogNotes = () => (screen.getByLabelText("Notes i ressenya") as HTMLTextAreaElement).value;

    beforeEach(() => {
      vi.spyOn(authModule, "useAuth").mockReturnValue({
        user: { id: "user-1", username: "nils", name: "@nils" },
        token: "token",
      } as ReturnType<typeof authModule.useAuth>);
      vi.spyOn(api, "fetchUserVisits").mockResolvedValue([]);
      vi.spyOn(api, "saveUserVisitApi").mockImplementation((log) =>
        Promise.resolve(log as Awaited<ReturnType<typeof api.saveUserVisitApi>>),
      );
    });

    afterEach(() => {
      vi.restoreAllMocks();
      localStorage.clear();
    });

    it("does not save a visit until its leaves are chosen", async () => {
      await open([]);
      fireEvent.click(screen.getByRole("button", { name: "Hi he estat" }));
      expect(dialogRating()).toBe("0");
      expect(dialogNotes()).toBe("");
      fireEvent.click(screen.getByRole("button", { name: /Desa la visita/ }));
      expect(screen.getByRole("alert").textContent).toBe("Tria les fulles per desar la visita.");
      expect(diary.getDiaryLogs("user-1")).toHaveLength(0);
    });

    it("shows the person's own rating once, and not among what others say", async () => {
      saveVisitLog({ ...visit, visitDate: `${new Date().getFullYear()}-01-15`, rating: 3, notes: "Molt bo" });
      await open([mine, { ...mine, id: "rev-2", userId: "user-2", userName: "Clara", comment: "Hi tornaré", leavesScore: 4 }]);
      expect(screen.getByRole("button", { name: /3,0 de 5 fulles.*15 gen/ })).toBeDefined();
      expect(await screen.findByText("Hi tornaré")).toBeDefined();
      expect(screen.queryByText("Molt bo")).toBeNull();
      await openVisits();
      expect(screen.getByText("Molt bo")).toBeDefined();
    });

    it("keeps the text of the review it will replace", async () => {
      await open([mine]);
      await logAnother();
      expect(dialogRating()).toBe("3");
      expect(dialogNotes()).toBe("Molt bo");
    });

    const edit = async () => {
      await openVisits();
      fireEvent.click(screen.getAllByRole("button", { name: "Edita" })[0]!);
    };

    it("starts from the review when it is edited and there is no visit", async () => {
      await open([mine]);
      await edit();
      expect(dialogRating()).toBe("3");
      expect(dialogNotes()).toBe("Molt bo");
    });

    it("edits the last visit instead of logging one for today", async () => {
      vi.spyOn(diary, "sendVisit").mockResolvedValue(true);
      saveVisitLog({ ...visit, visitDate: "2026-11-02", rating: 5, notes: "La primera" });
      const last = saveVisitLog({ ...visit, visitDate: "2026-12-01", rating: 3, notes: "Molt bo", dishesTried: ["Hummus"] });
      await open([mine]);
      await edit();
      expect(screen.getByLabelText<HTMLInputElement>("Data de la visita").value).toBe("2026-12-01");
      expect(screen.getByText("Hummus")).toBeDefined();

      fireEvent.change(screen.getByLabelText("Notes i ressenya"), { target: { value: "Molt bo!" } });
      fireEvent.click(screen.getByRole("button", { name: /Desa la visita/ }));
      const saved = diary.getDiaryLogs("user-1");
      expect(saved).toHaveLength(2);
      expect(saved[0]).toMatchObject({ id: last.id, visitDate: "2026-12-01", notes: "Molt bo!", dishesTried: ["Hummus"] });
    });

    it("does not publish an old visit over the review of the last one, nor copy its text", async () => {
      const send = vi.spyOn(diary, "sendVisit").mockResolvedValue(true);
      saveVisitLog({ ...visit, visitDate: "2026-01-02", rating: 2 });
      saveVisitLog({ ...visit, visitDate: "2026-12-01", rating: 3, notes: "Molt bo" });
      await open([mine]);
      await openVisits();
      fireEvent.click(screen.getAllByRole("button", { name: "Edita" })[1]!);
      expect(screen.getByLabelText<HTMLInputElement>("Data de la visita").value).toBe("2026-01-02");
      expect(dialogNotes()).toBe("");
      fireEvent.change(screen.getByLabelText("Notes i ressenya"), { target: { value: "Fluix" } });
      fireEvent.click(screen.getByRole("button", { name: /Desa la visita/ }));
      expect(send.mock.lastCall![0]).toMatchObject({ visitDate: "2026-01-02", notes: "Fluix", unpublishedReview: undefined });
    });

    it("does not publish over the last review a new visit from before", async () => {
      const send = vi.spyOn(diary, "sendVisit").mockResolvedValue(true);
      saveVisitLog({ ...visit, visitDate: "2026-12-01", rating: 3, notes: "Molt bo" });
      await open([mine]);
      await logAnother();
      fireEvent.change(screen.getByLabelText("Data de la visita"), { target: { value: "2026-01-02" } });
      fireEvent.click(screen.getByRole("button", { name: /Desa la visita/ }));
      expect(send.mock.lastCall![0]).toMatchObject({ visitDate: "2026-01-02", unpublishedReview: undefined });
    });

    it("does not move a visit onto the day of another one", async () => {
      saveVisitLog({ ...visit, visitDate: "2026-12-01", rating: 3, notes: "Dinar" });
      saveVisitLog({ ...visit, visitDate: "2026-12-02", rating: 4, notes: "Sopar" });
      await open([mine]);
      await openVisits();
      fireEvent.click(screen.getAllByRole("button", { name: "Edita" })[0]!);
      fireEvent.change(screen.getByLabelText("Data de la visita"), { target: { value: "2026-12-01" } });
      fireEvent.click(screen.getByRole("button", { name: /Desa la visita/ }));
      expect(screen.getByRole("alert").textContent).toContain("Ja tens una visita aquest dia");
      expect(diary.getDiaryLogs("user-1")).toHaveLength(2);
    });

    it("shows the last visit also when it has no date", async () => {
      saveVisitLog({ ...visit, visitDate: "2020-12-10", rating: 3 });
      saveVisitLog({ ...visit, rating: 5 });
      await open([]);
      expect(screen.getByRole("button", { name: /Les teves visites: 5,0/ })).toBeDefined();
    });

    it("does not make up a day to correct a review without a visit", async () => {
      await open([mine]);
      await edit();
      expect(screen.getByLabelText<HTMLInputElement>("Data de la visita").value).toBe("");
    });

    it("does not replace the visit of the same day with another one", async () => {
      const today = new Date().toISOString().slice(0, 10);
      saveVisitLog({ ...visit, visitDate: today, rating: 3, notes: "Dinar" });
      await open([mine]);
      await logAnother();
      fireEvent.click(screen.getByRole("button", { name: /Desa la visita/ }));
      expect(screen.getByRole("alert").textContent).toContain("Ja tens una visita aquest dia");
      expect(diary.getDiaryLogs("user-1")).toMatchObject([{ notes: "Dinar" }]);
    });

    it("finds the last visit when it was logged on another device", async () => {
      vi.spyOn(api, "fetchUserVisits").mockResolvedValue([
        { ...visit, id: crypto.randomUUID(), visitDate: "2026-12-20", rating: 4, notes: "Des del mòbil", dishesTried: [], createdAt: "2026-12-20T10:00:00Z", updatedAt: "2026-12-20T10:00:00Z" },
      ]);
      await open([mine]);
      await edit();
      expect(screen.getByLabelText<HTMLInputElement>("Data de la visita").value).toBe("2026-12-20");
      expect(dialogNotes()).toBe("Des del mòbil");
    });

    it("fills in the review if it arrives with the dialog already open", async () => {
      const late = Promise.withResolvers<Awaited<ReturnType<typeof api.getRestaurantReviews>>>();
      vi.spyOn(api, "getRestaurantReviews").mockReturnValue(late.promise);
      render(<RestaurantReviews restaurant={mockRestaurant} />);
      fireEvent.click(screen.getByRole("button", { name: "Hi he estat" }));
      expect(dialogNotes()).toBe("");

      late.resolve({ reviews: [mine], stats });
      await waitFor(() => expect(dialogNotes()).toBe("Molt bo"));
    });

    it("starts from the review that is still waiting to be sent", async () => {
      const review = { leavesScore: 2, comment: "Encara no enviada" };
      saveVisitLog({ ...visit, rating: 2, review });
      await open([mine]);
      await logAnother();
      expect(dialogRating()).toBe("2");
      expect(dialogNotes()).toBe("Encara no enviada");
    });

    it("does not carry a review over to the next place on the map", async () => {
      vi.spyOn(api, "getRestaurantReviews").mockImplementation((id) =>
        id === mockRestaurant.id ? Promise.resolve({ reviews: [mine], stats }) : Promise.reject(new Error("offline")),
      );
      const { rerender } = render(<RestaurantReviews restaurant={mockRestaurant} />);
      await screen.findByRole("button", { name: /Les teves visites/ });

      rerender(<RestaurantReviews restaurant={{ ...mockRestaurant, id: "rest-test-2", name: "Another" }} />);
      fireEvent.click(screen.getByRole("button", { name: "Hi he estat" }));
      expect(dialogRating()).toBe("0");
      expect(dialogNotes()).toBe("");
    });
  });

  it("renders in English when language is switched to en", async () => {
    setLanguage("en");
    vi.spyOn(api, "getRestaurantReviews").mockResolvedValue({
      reviews: [],
      stats: {
        averageLeaves: 0,
        totalReviews: 0,
        distribution: { 1: 0, 2: 0, 3: 0, 4: 0, 5: 0 },
      },
    });

    render(
      <AuthProvider>
        <RestaurantReviews restaurant={mockRestaurant} />
      </AuthProvider>
    );

    await waitFor(() => {
      expect(screen.getByText("This place has no community reviews yet.")).toBeDefined();
    });

    // Open modal in English
    fireEvent.click(screen.getByRole("button", { name: "Been here" }));
    expect(screen.getByRole("dialog", { name: "Sign in to rate" })).toBeDefined();
    expect(screen.getByRole("button", { name: "Continue with Google" })).toBeDefined();
  });

  it("blends the provisional external rating with community reviews and credits its sources", async () => {
    vi.spyOn(api, "getRestaurantReviews").mockResolvedValue({
      reviews: [],
      stats: {
        averageLeaves: 3,
        totalReviews: 1,
        distribution: { 1: 0, 2: 0, 3: 1, 4: 0, 5: 0 },
      },
    });
    const rated: RestaurantCandidate = {
      ...mockRestaurant,
      externalRating: {
        rating: 4.6,
        weight: 5,
        votes: 120,
        sources: [
          {
            source: "bveg",
            sourceName: "Barcelona Veg Friendly",
            sourceUrl: "https://barcelona-veg-friendly.com/",
            rating: 4.6,
            rawAverage: 4.78,
            votes: 120,
            capturedAt: "2026-12-11",
          },
        ],
      },
    };

    const onRating = vi.fn();
    render(
      <AuthProvider>
        <RestaurantReviews restaurant={rated} onRating={onRating} />
      </AuthProvider>
    );

    // (5 × 4.6 + 3) / 6 = 4.33…
    await waitFor(() => expect(onRating).toHaveBeenLastCalledWith(expect.closeTo(4.33, 1)));
    expect(screen.getByText(/Valoració provisional/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Barcelona Veg Friendly" })).toBeDefined();
  });
});
