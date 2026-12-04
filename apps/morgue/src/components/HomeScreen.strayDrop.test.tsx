import { cleanup, fireEvent, render, screen } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import { capturedBundles, publicLoader } from "../testing/fixtures.js";
import { clearMatchMedia } from "../testing/motion.js";

const files = { dataTransfer: { types: ["Files"], files: [] as File[] } };
const text = { dataTransfer: { types: ["text/plain"] } };

beforeEach(() => {
  clearMatchMedia();
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("stray file drops on the home page", () => {
  it("are cancelled outside the drop zone and do not navigate", async () => {
    render(<App loader={publicLoader(capturedBundles())} />);
    await screen.findByRole("group", { name: "Drop a bundle here" });
    const before = window.location.hash;
    // fireEvent returns false when the event was cancelled with preventDefault.
    expect(fireEvent.dragOver(document.body, files)).toBe(false);
    expect(fireEvent.drop(document.body, files)).toBe(false);
    expect(window.location.hash).toBe(before);
    expect(screen.getByRole("group", { name: "Drop a bundle here" })).toBeInTheDocument();
  });

  it("leaves non-file drags alone", async () => {
    render(<App loader={publicLoader(capturedBundles())} />);
    await screen.findByRole("group", { name: "Drop a bundle here" });
    expect(fireEvent.drop(document.body, text)).toBe(true);
  });

  it("stops listening when the home page unmounts", async () => {
    const { unmount } = render(<App loader={publicLoader(capturedBundles())} />);
    await screen.findByRole("group", { name: "Drop a bundle here" });
    unmount();
    expect(fireEvent.drop(document.body, files)).toBe(true);
    expect(fireEvent.dragOver(document.body, files)).toBe(true);
  });
});
