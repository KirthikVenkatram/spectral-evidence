import { act, renderHook } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { useDocumentHidden } from "./useDocumentHidden.js";

function setHidden(value: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("useDocumentHidden properties", () => {
  afterEach(() => setHidden(false));

  // Feature: morgue-ui-seance-restyle, Property 7: The page-hidden attribute always reflects the latest visibility state
  // **Validates: Requirements 17.4**
  it("equals document.hidden after every visibilitychange in any sequence", () => {
    fc.assert(
      fc.property(fc.array(fc.boolean(), { minLength: 1, maxLength: 30 }), (toggles) => {
        setHidden(false);
        const { result, unmount } = renderHook(() => useDocumentHidden());
        for (const hidden of toggles) {
          act(() => setHidden(hidden));
          expect(result.current).toBe(hidden);
        }
        unmount();
      }),
      { numRuns: 100 },
    );
  });
});
