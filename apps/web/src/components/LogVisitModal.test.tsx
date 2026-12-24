// @vitest-environment jsdom
import { describe, expect, it, beforeEach, afterEach, vi } from "vitest";
import { act, render, screen, fireEvent, cleanup } from "@testing-library/react";
import { LogVisitModal } from "./LogVisitModal";
import * as authModule from "../auth";
import * as diaryModule from "../utils/diary";

describe("LogVisitModal", () => {
  const mockUser = {
    id: "user-test-modal",
    username: "vegi_reviewer",
    name: "@vegi_reviewer",
  };

  const sampleRestaurant = {
    id: "rest-roots",
    name: "Roots Vegan",
    address: "Carrer de Girona, 116",
    cuisine: "Burger",
  };

  beforeEach(() => {
    vi.useFakeTimers();
    localStorage.clear();
    vi.restoreAllMocks();
    vi.spyOn(authModule, "useAuth").mockReturnValue({
      user: mockUser,
      session: null,
      token: "test-token",
      loading: false,
      signInWithGoogle: vi.fn(),
      signInWithApple: vi.fn(),
      signInWithMagicLink: vi.fn(),
      signInWithPassword: vi.fn(),
      signUpWithPassword: vi.fn(),
      signOut: vi.fn(),
      loginWithUsername: vi.fn(),
      updateUsername: vi.fn(),
      loginAsDemoUser: vi.fn(),
    });
  });

  afterEach(() => {
    vi.runOnlyPendingTimers();
    vi.useRealTimers();
    cleanup();
  });

  it("supports quick adding menu dish suggestions and custom off-menu dishes", () => {
    const saveSpy = vi.spyOn(diaryModule, "saveVisitLog").mockReturnValue({
      id: "log-1",
      userId: mockUser.id,
      restaurantId: sampleRestaurant.id,
      restaurantName: sampleRestaurant.name,
      rating: 4.5,
      createdAt: "",
      updatedAt: "",
    });

    render(
      <LogVisitModal
        restaurant={sampleRestaurant}
        isOpen={true}
        onClose={vi.fn()}
        menuDishes={["Roots Classic Burger", "Truffle Fries"]}
      />,
    );

    // 1. Click menu suggestion chip
    const burgerChip = screen.getByRole("button", { name: /Roots Classic Burger/i });
    fireEvent.click(burgerChip);

    // Should appear in tags
    expect(screen.getByText("Roots Classic Burger")).toBeDefined();

    // 2. Add custom off-menu dish
    const customInput = screen.getByLabelText("Another dish");
    fireEvent.change(customInput, { target: { value: "Postre especial de la casa (fora de carta)" } });
    const addBtn = screen.getByRole("button", { name: "Add" });
    fireEvent.click(addBtn);

    expect(screen.getByText("Postre especial de la casa (fora de carta)")).toBeDefined();

    // 3. Submit form
    const submitBtn = screen.getByRole("button", { name: /Save visit/i });
    fireEvent.click(submitBtn);

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        userId: mockUser.id,
        restaurantId: sampleRestaurant.id,
        dishesTried: ["Roots Classic Burger", "Postre especial de la casa (fora de carta)"],
      }),
    );
  });

  it("allows deselecting date to save dateless visit", () => {
    const saveSpy = vi.spyOn(diaryModule, "saveVisitLog").mockReturnValue({
      id: "log-2",
      userId: mockUser.id,
      restaurantId: sampleRestaurant.id,
      restaurantName: sampleRestaurant.name,
      rating: 5.0,
      createdAt: "",
      updatedAt: "",
    });

    render(
      <LogVisitModal
        restaurant={sampleRestaurant}
        isOpen={true}
        onClose={vi.fn()}
      />,
    );

    fireEvent.click(screen.getByRole("button", { name: "Remove the date" }));
    expect(screen.getByLabelText<HTMLInputElement>("Visit date").value).toBe("");

    // Submit
    const submitBtn = screen.getByRole("button", { name: /Save visit/i });
    fireEvent.click(submitBtn);

    expect(saveSpy).toHaveBeenCalledWith(
      expect.objectContaining({
        visitDate: undefined,
      }),
    );
  });

  it("folds dishes and tags, and says how many are chosen", () => {
    render(<LogVisitModal restaurant={sampleRestaurant} isOpen onClose={vi.fn()} menuDishes={["Hummus"]} />);
    const dishes = screen.getByText("What did you eat?").closest("details")!;
    const tags = screen.getByText("What stands out?").closest("details")!;
    expect([dishes.open, tags.open]).toEqual([false, false]);

    fireEvent.click(screen.getByText("Hummus"));
    expect(dishes.querySelector("summary")!.textContent).toMatch(/1$/);
    expect(tags.querySelector("summary")!.textContent).not.toMatch(/\d/);
  });

  it("takes a dish out when it is tapped again", () => {
    render(<LogVisitModal restaurant={sampleRestaurant} isOpen onClose={vi.fn()} menuDishes={["Hummus"]} />);
    const dish = screen.getByRole("button", { name: "Hummus" });
    fireEvent.click(dish);
    expect(dish.getAttribute("aria-pressed")).toBe("true");
    fireEvent.click(dish);
    expect(dish.getAttribute("aria-pressed")).toBe("false");
  });

  it("says in words how good the rating is", () => {
    render(<LogVisitModal restaurant={sampleRestaurant} initialRating={4.5} isOpen onClose={vi.fn()} />);
    expect(screen.getByText("4.5 leaves · Very good")).toBeDefined();
  });

  it("does not ask for photos, and keeps those of a visit from before, its notes and its dishes", () => {
    vi.spyOn(diaryModule, "sendVisit").mockResolvedValue(true);
    const photos = ["data:image/png;base64,AA"];
    diaryModule.saveVisitLog({
      userId: mockUser.id,
      restaurantId: sampleRestaurant.id,
      restaurantName: sampleRestaurant.name,
      visitDate: new Date().toISOString().slice(0, 10),
      rating: 4,
      photos,
      notes: "Very good",
      dishesTried: ["Hummus"],
    });

    render(<LogVisitModal restaurant={sampleRestaurant} isOpen onClose={vi.fn()} />);
    expect(screen.getByRole("dialog").querySelector("input[type=file]")).toBeNull();
    expect(screen.queryByText(/photo/i)).toBeNull();

    // Logged again on the same day: it is the same entry.
    fireEvent.click(screen.getByRole("button", { name: /Save visit/i }));
    expect(diaryModule.getDiaryLogs(mockUser.id)).toMatchObject([
      { photos, notes: "Very good", dishesTried: ["Hummus"] },
    ]);
  });

  it("empties the notes when the text it opened with is deleted", () => {
    vi.spyOn(diaryModule, "sendVisit").mockResolvedValue(true);
    render(<LogVisitModal restaurant={sampleRestaurant} initialNotes="Very good" isOpen onClose={vi.fn()} />);
    fireEvent.change(screen.getByDisplayValue("Very good"), { target: { value: "" } });
    fireEvent.click(screen.getByRole("button", { name: /Save visit/i }));
    expect(diaryModule.getDiaryLogs(mockUser.id)[0]!.notes).toBe("");
  });

  describe("telling whether it was saved", () => {
    const openRated = (props: Partial<Parameters<typeof LogVisitModal>[0]> = {}) => {
      const onClose = vi.fn();
      const onSaved = vi.fn();
      render(<LogVisitModal restaurant={sampleRestaurant} isOpen onClose={onClose} onSaved={onSaved} {...props} />);
      fireEvent.keyDown(screen.getByRole("slider", { name: "Rating" }), { key: "ArrowRight" });
      return { onClose, onSaved };
    };
    const save = () => fireEvent.click(screen.getByRole("button", { name: /Save visit/i }));
    const pass = (ms: number) => act(() => vi.advanceTimersByTimeAsync(ms));

    it("says saved, and closes, only once the account has it", async () => {
      const send = Promise.withResolvers<boolean>();
      vi.spyOn(diaryModule, "sendVisit").mockReturnValue(send.promise);
      const { onClose, onSaved } = openRated();

      save();
      await pass(100);
      expect(screen.queryByText("Saved!")).toBeNull();
      expect(screen.getByText("Saving…")).toBeDefined();

      send.resolve(true);
      await pass(0);
      expect(screen.getByText("Saved!")).toBeDefined();
      await pass(600);
      expect(onSaved).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it("says the review is not published when it could not be sent", async () => {
      vi.spyOn(diaryModule, "sendVisit").mockResolvedValue(false);
      const { onClose, onSaved } = openRated();

      save();
      await pass(5_000);
      expect(screen.getByRole("alert").textContent).toMatch(/review is not published yet/);
      expect(screen.queryByText("Saved!")).toBeNull();
      expect(onClose).not.toHaveBeenCalled();

      fireEvent.click(screen.getByText("Close"));
      expect(onSaved).toHaveBeenCalledOnce();
      expect(onClose).toHaveBeenCalledOnce();
    });

    it("does not wait for a server that is waking up", async () => {
      vi.spyOn(diaryModule, "sendVisit").mockReturnValue(new Promise(() => {}));
      openRated();
      save();
      await pass(4_000);
      expect(screen.getByRole("alert").textContent).toMatch(/not published yet/);
    });

    it("says so when the device has no space left, and keeps what was written", () => {
      const send = vi.spyOn(diaryModule, "sendVisit");
      vi.spyOn(diaryModule, "saveVisitLog").mockImplementation(() => {
        throw new DOMException("full", "QuotaExceededError");
      });
      openRated();
      fireEvent.change(screen.getByLabelText("Notes and review"), { target: { value: "Molt bo" } });
      save();
      expect(screen.getByRole("alert").textContent).toMatch(/was not saved/);
      expect(screen.getByDisplayValue("Molt bo")).toBeDefined();
      expect(send).not.toHaveBeenCalled();
    });

    it("asks to shorten a review the API would reject, before saving anything", () => {
      const saveSpy = vi.spyOn(diaryModule, "saveVisitLog");
      openRated();
      fireEvent.change(screen.getByLabelText("Notes and review"), { target: { value: "a".repeat(501) } });
      save();
      expect(screen.getByRole("alert").textContent).toMatch(/500 characters/);
      expect(saveSpy).not.toHaveBeenCalled();
    });

    it("lets the rest of an old entry with long notes be changed, without publishing it", () => {
      const saveSpy = vi.spyOn(diaryModule, "saveVisitLog");
      const initialLog = {
        id: "11111111-1111-4111-8111-111111111111",
        userId: mockUser.id,
        restaurantId: sampleRestaurant.id,
        restaurantName: sampleRestaurant.name,
        rating: 4,
        notes: "a".repeat(600),
        createdAt: "2026-10-01",
        updatedAt: "2026-10-01",
      };
      render(<LogVisitModal restaurant={sampleRestaurant} isOpen onClose={vi.fn()} initialLog={initialLog} />);
      save();
      expect(screen.queryByText(/500 characters/)).toBeNull();
      expect(saveSpy).toHaveBeenCalledWith(expect.objectContaining({ notes: initialLog.notes, review: undefined }));
    });
  });
});
