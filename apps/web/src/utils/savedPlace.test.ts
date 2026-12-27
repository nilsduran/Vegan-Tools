// @vitest-environment jsdom
import { renderHook } from "@testing-library/react";
import { afterEach, expect, it } from "vitest";
import { useSavedPlace } from "./savedPlace";
import { isLiked, toggleLiked } from "./userLists";

afterEach(() => localStorage.clear());

it("keeps a place that was already liked when signing in to like it", () => {
  toggleLiked("a");
  const { result } = renderHook(() => useSavedPlace("a", false));
  expect(result.current.liked).toBe(false);
  result.current.add("liked");
  expect(isLiked("a")).toBe(true);
});
