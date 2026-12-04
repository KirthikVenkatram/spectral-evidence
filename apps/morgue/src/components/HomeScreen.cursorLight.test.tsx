import { Profiler } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import { capturedBundles } from "../testing/fixtures.js";
import { clearMatchMedia } from "../testing/motion.js";
import { HomeScreen } from "./HomeScreen.js";

function stubMedia(opts: { hoverNone?: boolean; reduce?: boolean }) {
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches:
        (query === "(hover: none)" && !!opts.hoverNone) ||
        (query.includes("prefers-reduced-motion") && !!opts.reduce),
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
}

let commits = 0;
function renderHome() {
  const data = {
    bundles: capturedBundles(),
    rejected: [],
    answerIndex: [],
    loader: {} as never,
  };
  const view = render(
    <DataContext.Provider value={data}>
      <Profiler id="home" onRender={() => commits++}>
        <HomeScreen />
      </Profiler>
    </DataContext.Provider>,
  );
  const hero = view.container.querySelector<HTMLElement>(".hero")!;
  return { hero, light: () => view.container.querySelector<HTMLElement>(".hero__light") };
}

let rafCallbacks: FrameRequestCallback[];
let rafSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  commits = 0;
  rafCallbacks = [];
  rafSpy = vi.fn((cb: FrameRequestCallback) => rafCallbacks.push(cb));
  vi.stubGlobal("requestAnimationFrame", rafSpy);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearMatchMedia();
});

describe("HomeScreen cursor light", () => {
  it("schedules one rAF per batch of moves and writes --mx/--my without re-rendering", () => {
    stubMedia({});
    const { hero, light } = renderHome();
    const el = light()!;
    expect(el).toHaveAttribute("aria-hidden", "true");
    const before = commits;
    const rafBefore = rafSpy.mock.calls.length;

    fireEvent.pointerMove(hero, { clientX: 10, clientY: 20 });
    fireEvent.pointerMove(hero, { clientX: 30, clientY: 40 });
    fireEvent.pointerMove(hero, { clientX: 50, clientY: 60 });
    expect(rafSpy.mock.calls.length - rafBefore).toBe(1);
    expect(el.style.getPropertyValue("--mx")).toBe("");

    rafCallbacks.shift()!(0);
    expect(el.style.getPropertyValue("--mx")).toMatch(/%$/);
    expect(el.style.getPropertyValue("--my")).toBe("20px");
    expect(commits).toBe(before);

    // The next batch schedules a new frame.
    fireEvent.pointerMove(hero, { clientX: 70, clientY: 80 });
    expect(rafSpy.mock.calls.length - rafBefore).toBe(2);
  });

  it("is inactive until the pointer enters and fades out on leave", () => {
    stubMedia({});
    const { hero, light } = renderHome();
    expect(light()).toHaveAttribute("data-active", "false");
    fireEvent.pointerEnter(hero);
    expect(light()).toHaveAttribute("data-active", "true");
    fireEvent.pointerLeave(hero);
    expect(light()).toHaveAttribute("data-active", "false");
  });

  it("is disabled when the device reports (hover: none)", () => {
    stubMedia({ hoverNone: true });
    const { hero, light } = renderHome();
    expect(light()).toBeNull();
    const before = rafSpy.mock.calls.length;
    fireEvent.pointerMove(hero, { clientX: 10, clientY: 10 });
    expect(rafSpy.mock.calls.length).toBe(before);
  });

  it("is disabled under reduced motion", () => {
    stubMedia({ reduce: true });
    const { hero, light } = renderHome();
    expect(light()).toBeNull();
    const before = rafSpy.mock.calls.length;
    fireEvent.pointerMove(hero, { clientX: 10, clientY: 10 });
    expect(rafSpy.mock.calls.length).toBe(before);
  });
});
