// @vitest-environment jsdom
import { render, screen, fireEvent, cleanup } from "@testing-library/react";
import { describe, expect, it, vi, afterEach } from "vitest";
import { LeafRating } from "./LeafRating";

describe("LeafRating Component", () => {
  afterEach(() => {
    cleanup();
  });

  it("renders 5 leaf slots by default", () => {
    render(<LeafRating value={0} />);
    const slots = screen.getAllByTestId(/^leaf-slot-/);
    expect(slots).toHaveLength(5);
  });

  it("renders 4 full leaves and 1 empty leaf for score 4.0", () => {
    const { container } = render(<LeafRating value={4.0} />);
    const paths = container.querySelectorAll("path[fill='var(--green)']");
    expect(paths.length).toBe(4);
  });

  it("renders 3 full leaves and 1 half leaf for score 3.5", () => {
    const { container } = render(<LeafRating value={3.5} />);
    const fullPaths = container.querySelectorAll("path[fill='var(--green)']");
    expect(fullPaths.length).toBe(3);

    const halfPaths = container.querySelectorAll("path[fill*='url(#leaf-grad']");
    expect(halfPaths.length).toBe(1);
  });

  it("paints each tenth of a leaf, a bit more every time", () => {
    const edges = [4.1, 4.2, 4.3, 4.4, 4.5, 4.6, 4.7, 4.8, 4.9].map((score) => {
      const { container, unmount } = render(<LeafRating value={score} />);
      expect(container.querySelectorAll("path[fill='var(--green)']")).toHaveLength(4);
      const edge = Number(container.querySelector("stop")!.getAttribute("offset"));
      unmount();
      return edge;
    });
    expect(edges).toEqual([...new Set(edges)].sort((a, b) => a - b));
    // Half the area of the leaf is a little to the right of the middle of the drawing.
    expect(edges[4]! * 24).toBeCloseTo(12.8);
    expect(edges[0]! * 24).toBeCloseTo(7.2);
    expect(edges[8]! * 24).toBeCloseTo(18.3);
  });

  it("agrees with the number next to it when the average is not round", () => {
    const { container } = render(<LeafRating value={3.96} showScore />);
    expect(screen.getByText("4.0")).toBeDefined();
    expect(container.querySelectorAll("path[fill='var(--green)']")).toHaveLength(4);
    expect(container.querySelector("stop")).toBeNull();
  });

  it("handles left half and right half clicks in interactive mode", () => {
    const handleChange = vi.fn();
    const { getByTestId } = render(<LeafRating value={0} interactive onChange={handleChange} />);

    const slot2 = getByTestId("leaf-slot-2");
    slot2.getBoundingClientRect = () => ({
      left: 100,
      right: 140,
      top: 50,
      bottom: 90,
      width: 40,
      height: 40,
      x: 100,
      y: 50,
      toJSON: () => {},
    });

    fireEvent.click(slot2, { clientX: 110 });
    expect(handleChange).toHaveBeenCalledWith(2.5);

    fireEvent.click(slot2, { clientX: 130 });
    expect(handleChange).toHaveBeenCalledWith(3.0);
  });

  it("supports keyboard arrow navigation", () => {
    const handleChange = vi.fn();
    const { container } = render(<LeafRating value={3.0} interactive onChange={handleChange} />);
    const containerEl = container.querySelector(".leaf-rating-container");
    expect(containerEl).not.toBeNull();

    fireEvent.keyDown(containerEl!, { key: "ArrowRight" });
    expect(handleChange).toHaveBeenCalledWith(3.5);

    fireEvent.keyDown(containerEl!, { key: "ArrowLeft" });
    expect(handleChange).toHaveBeenCalledWith(2.5);
  });

  it("answers to Enter without choosing a rating", () => {
    const onChange = vi.fn();
    const onConfirm = vi.fn();
    render(<LeafRating interactive onChange={onChange} onConfirm={onConfirm} ariaLabel="Leaves" />);
    fireEvent.keyDown(screen.getByRole("slider", { name: "Leaves" }), { key: "Enter" });
    expect(onConfirm).toHaveBeenCalledOnce();
    expect(onChange).not.toHaveBeenCalled();
  });
});
