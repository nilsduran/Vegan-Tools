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
      expect(
        screen.getByText(/Encara sense valoracions de la comunitat|No community ratings yet/i)
      ).toBeDefined();
    });

    expect(
      screen.getByText(/Aquest restaurant encara no té valoracions|This restaurant does not have community reviews/i)
    ).toBeDefined();
    expect(screen.getByRole("button", { name: /Valora o apunta una visita|Rate or log a visit/i })).toBeDefined();
  });

  it("displays community reviews and leaves score badge", async () => {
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
      expect(screen.getByText(/1 valoració de la comunitat/i)).toBeDefined();
    });
  });

  it("opens auth modal when clicking review trigger while unauthenticated", async () => {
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
      expect(screen.getByRole("button", { name: /Valora o apunta una visita/i })).toBeDefined();
    });

    const triggerBtn = screen.getByRole("button", { name: /Valora o apunta una visita/i });
    fireEvent.click(triggerBtn);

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
      const { container } = render(<RestaurantReviews restaurant={mockRestaurant} />);
      if (reviews.length > 0) await screen.findByText("Molt bo");
      return container;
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

    it("keeps the leaves that were tapped", async () => {
      const container = await open([]);
      fireEvent.click(container.querySelector(".reviews-center-leaves [data-testid=leaf-slot-3]")!);
      expect(dialogRating()).toBe("4");
      expect(dialogNotes()).toBe("");
    });

    it("keeps the text of the review it will replace", async () => {
      const container = await open([mine]);
      fireEvent.click(container.querySelector(".reviews-center-leaves [data-testid=leaf-slot-4]")!);
      expect(dialogRating()).toBe("5");
      expect(dialogNotes()).toBe("Molt bo");
    });

    const edit = async () => {
      fireEvent.click(screen.getByRole("button", { name: /Edita la ressenya/ }));
      await screen.findByRole("dialog");
    };
    const visit = { userId: "user-1", restaurantId: mockRestaurant.id, restaurantName: mockRestaurant.name };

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
      const { container } = render(<RestaurantReviews restaurant={mockRestaurant} />);
      fireEvent.click(container.querySelector(".reviews-center-leaves [data-testid=leaf-slot-4]")!);
      expect(dialogNotes()).toBe("");

      late.resolve({ reviews: [mine], stats });
      await waitFor(() => expect(dialogNotes()).toBe("Molt bo"));
      expect(dialogRating()).toBe("5");
    });

    it("starts from the review that is still waiting to be sent", async () => {
      const review = { leavesScore: 2, comment: "Encara no enviada", userName: "nils" };
      saveVisitLog({ ...visit, rating: 2, review });
      const container = await open([mine]);
      fireEvent.click(container.querySelector(".reviews-center-leaves [data-testid=leaf-slot-4]")!);
      expect(dialogRating()).toBe("5");
      expect(dialogNotes()).toBe("Encara no enviada");
    });

    it("does not carry a review over to the next place on the map", async () => {
      vi.spyOn(api, "getRestaurantReviews").mockImplementation((id) =>
        id === mockRestaurant.id ? Promise.resolve({ reviews: [mine], stats }) : Promise.reject(new Error("offline")),
      );
      const { container, rerender } = render(<RestaurantReviews restaurant={mockRestaurant} />);
      await screen.findByText("Molt bo");

      rerender(<RestaurantReviews restaurant={{ ...mockRestaurant, id: "rest-test-2", name: "Another" }} />);
      fireEvent.click(container.querySelector(".reviews-center-leaves [data-testid=leaf-slot-3]")!);
      expect(dialogRating()).toBe("4");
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
      expect(screen.getByText("No community ratings yet")).toBeDefined();
      expect(screen.getByText("This place has no community reviews yet.")).toBeDefined();
      expect(screen.getByRole("button", { name: "Rate or log a visit" })).toBeDefined();
    });

    // Open modal in English
    fireEvent.click(screen.getByRole("button", { name: "Rate or log a visit" }));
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

    render(
      <AuthProvider>
        <RestaurantReviews restaurant={rated} />
      </AuthProvider>
    );

    // (5 × 4.6 + 3) / 6 = 4.33…, shown with one decimal.
    await waitFor(() => expect(screen.getByText("4.3")).toBeDefined());
    expect(screen.getByText(/Valoració provisional/)).toBeDefined();
    expect(screen.getByRole("link", { name: "Barcelona Veg Friendly" })).toBeDefined();
  });
});
