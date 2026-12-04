import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { useReducedMotion } from "./useReducedMotion.js";

type Listener = () => void;

function stubMatchMedia(initial: boolean) {
  const listeners = new Set<Listener>();
  const query = {
    matches: initial,
    addEventListener: vi.fn((_: string, l: Listener) => listeners.add(l)),
    removeEventListener: vi.fn((_: string, l: Listener) => listeners.delete(l)),
  };
  vi.stubGlobal("matchMedia", vi.fn(() => query));
  window.matchMedia = globalThis.matchMedia;
  return {
    query,
    listeners,
    set(value: boolean) {
      query.matches = value;
      for (const l of [...listeners]) l();
    },
  };
}

afterEach(() => {
  vi.unstubAllGlobals();
  // jsdom has no matchMedia, so removing the stub restores the default.
  delete (window as { matchMedia?: unknown }).matchMedia;
});

describe("useReducedMotion", () => {
  it("returns false when matchMedia is missing", () => {
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });

  it("returns true when the user prefers reduced motion", () => {
    stubMatchMedia(true);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(true);
  });

  it("returns false when the user does not", () => {
    stubMatchMedia(false);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
  });

  it("follows changes of the setting", () => {
    const mm = stubMatchMedia(false);
    const { result } = renderHook(() => useReducedMotion());
    expect(result.current).toBe(false);
    act(() => mm.set(true));
    expect(result.current).toBe(true);
    act(() => mm.set(false));
    expect(result.current).toBe(false);
  });

  it("unsubscribes on unmount", () => {
    const mm = stubMatchMedia(false);
    const { unmount } = renderHook(() => useReducedMotion());
    expect(mm.listeners.size).toBe(1);
    unmount();
    expect(mm.listeners.size).toBe(0);
  });
});
