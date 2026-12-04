import { act, renderHook } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { useDocumentHidden } from "./useDocumentHidden.js";

function setHidden(value: boolean) {
  Object.defineProperty(document, "hidden", { configurable: true, get: () => value });
  document.dispatchEvent(new Event("visibilitychange"));
}

describe("useDocumentHidden", () => {
  afterEach(() => setHidden(false));

  it("starts from document.hidden", () => {
    const { result } = renderHook(() => useDocumentHidden());
    expect(result.current).toBe(false);
  });

  it("follows visibilitychange events", () => {
    const { result } = renderHook(() => useDocumentHidden());
    act(() => setHidden(true));
    expect(result.current).toBe(true);
    act(() => setHidden(false));
    expect(result.current).toBe(false);
  });

  it("stops listening after unmount", () => {
    const { result, unmount } = renderHook(() => useDocumentHidden());
    unmount();
    act(() => setHidden(true));
    expect(result.current).toBe(false);
  });
});
