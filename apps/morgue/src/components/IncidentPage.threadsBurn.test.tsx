import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, fireEvent, render, screen } from "@testing-library/react";
import { parseBundle, type AnswerIndex, type EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import type { DataLoader } from "../data/loader.js";
import { burnName } from "../testing/burn.js";
import { IncidentPage, THREAD_RESTORE_DELAY_MS } from "./IncidentPage.js";

/** Validates: Requirements 16.9, 16.10 */

// Capture the props IncidentPage hands to the overlay. The wiring is what is under test.
const overlayProps = vi.hoisted(() => ({ current: { hidden: undefined as boolean | undefined } }));
vi.mock("./ThreadOverlay.js", () => ({
  ThreadOverlay: (props: { hidden?: boolean }) => {
    overlayProps.current = { hidden: props.hidden };
    return <div data-testid="thread-overlay" data-hidden={String(props.hidden)} />;
  },
}));

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");
const parsed = parseBundle(JSON.parse(readFileSync(join(CAPTURED, "oom-ghost.json"), "utf8")));
if (!parsed.success) throw new Error("oom-ghost fixture is invalid");
const bundle: EvidenceBundle = parsed.data;

function renderPage() {
  const loader = {
    loadBundles: async () => ({ bundles: [bundle], rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: [] }),
    loadAnswer: async () => ({ ok: false }),
  } as unknown as DataLoader;
  const index: AnswerIndex = [];
  render(
    <DataContext.Provider value={{ bundles: [bundle], rejected: [], answerIndex: index, loader }}>
      <IncidentPage bundle={bundle} />
    </DataContext.Provider>,
  );
}

const hidden = () => screen.getByTestId("thread-overlay").getAttribute("data-hidden");
const advance = (ms: number) => act(() => void vi.advanceTimersByTime(ms));

const original = window.matchMedia;

beforeEach(() => {
  vi.useFakeTimers({ shouldAdvanceTime: false });
  Element.prototype.scrollIntoView = vi.fn();
  window.matchMedia = ((query: string) => ({
    matches: false,
    media: query,
    addEventListener: () => {},
    removeEventListener: () => {},
    addListener: () => {},
    removeListener: () => {},
    onchange: null,
    dispatchEvent: () => false,
  })) as unknown as typeof window.matchMedia;
});

afterEach(() => {
  cleanup();
  vi.useRealTimers();
  window.matchMedia = original;
});

describe("IncidentPage Threads during burn and restore (16.9, 16.10)", () => {
  it("hides Threads instantly when a burn starts and shows them when the sequence ends", () => {
    renderPage();
    expect(hidden()).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    expect(hidden()).toBe("true");

    advance(1100);
    expect(hidden()).toBe("false");
  });

  it("holds Threads hidden for 3s after Restore all, then redraws them", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    advance(1200);
    expect(hidden()).toBe("false");

    fireEvent.click(screen.getByRole("button", { name: /^Restore all/ }));
    expect(hidden()).toBe("true");

    advance(THREAD_RESTORE_DELAY_MS - 100);
    expect(hidden()).toBe("true");
    advance(100);
    expect(hidden()).toBe("false");
  });

  it("does not start a second burn while one runs", () => {
    renderPage();
    fireEvent.click(screen.getByRole("button", { name: burnName("E004") }));
    const second = screen.getByRole("button", { name: burnName("E005") });
    fireEvent.click(second);
    expect(screen.getByRole("button", { name: /^Restore all/ })).toHaveTextContent("1 burned");
  });
});
