import { renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useHoverCapable } from "./useHoverCapable.js";

function stubMatchMedia(hoverNone: boolean) {
  const mm = vi.fn((q: string) => ({ matches: q === "(hover: none)" ? hoverNone : false }));
  vi.stubGlobal("matchMedia", mm);
  window.matchMedia = globalThis.matchMedia;
  return mm;
}

afterEach(() => {
  vi.unstubAllGlobals();
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("useHoverCapable", () => {
  it("returns true when matchMedia is missing", () => {
    const { result } = renderHook(() => useHoverCapable());
    expect(result.current).toBe(true);
  });

  it("returns false when (hover: none) matches", () => {
    const mm = stubMatchMedia(true);
    const { result } = renderHook(() => useHoverCapable());
    expect(result.current).toBe(false);
    expect(mm).toHaveBeenCalledWith("(hover: none)");
  });

  it("returns true when (hover: none) does not match", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useHoverCapable());
    expect(result.current).toBe(true);
  });
});
