import { vi } from "vitest";

/**
 * Stubs `window.matchMedia` so that `(prefers-reduced-motion: reduce)` reports `reduce`.
 * jsdom has no `matchMedia`, so `clearMatchMedia` restores that default.
 */
export function setReducedMotion(reduce: boolean): void {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      // A desktop-wide viewport, so the Thread overlay renders.
      matches: query.includes("min-width") || (reduce && query.includes("prefers-reduced-motion")),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
      addListener: vi.fn(),
      removeListener: vi.fn(),
      onchange: null,
      dispatchEvent: () => false,
    }),
  });
}

export function clearMatchMedia(): void {
  delete (window as { matchMedia?: unknown }).matchMedia;
}
