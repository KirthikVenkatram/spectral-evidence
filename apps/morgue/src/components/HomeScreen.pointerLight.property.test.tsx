import { Profiler } from "react";
import { cleanup, fireEvent, render } from "@testing-library/react";
import fc from "fast-check";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { DataContext } from "../data/DataContext.js";
import { capturedBundles } from "../testing/fixtures.js";
import { clearMatchMedia } from "../testing/motion.js";
import { HomeScreen } from "./HomeScreen.js";

let commits = 0;
let rafCallbacks: FrameRequestCallback[];
let rafSpy: ReturnType<typeof vi.fn>;

beforeEach(() => {
  commits = 0;
  rafCallbacks = [];
  rafSpy = vi.fn((cb: FrameRequestCallback) => rafCallbacks.push(cb));
  vi.stubGlobal("requestAnimationFrame", rafSpy);
  vi.stubGlobal("cancelAnimationFrame", vi.fn());
  Element.prototype.scrollIntoView = vi.fn();
  Object.defineProperty(window, "matchMedia", {
    configurable: true,
    writable: true,
    value: (query: string) => ({
      matches: false,
      media: query,
      addEventListener: vi.fn(),
      removeEventListener: vi.fn(),
    }),
  });
});

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
  clearMatchMedia();
});

const moveArb = fc.record({
  x: fc.integer({ min: 0, max: 2000 }),
  y: fc.integer({ min: 0, max: 2000 }),
});
// A run is a list of batches; each batch is >= 1 pointer moves followed by one frame firing.
const batchesArb = fc.array(fc.array(moveArb, { minLength: 1, maxLength: 12 }), {
  minLength: 1,
  maxLength: 6,
});

describe("HomeScreen pointer light properties", () => {
  // Feature: morgue-ui-seance-restyle, Property 6: The pointer light schedules at most one animation frame per batch of pointer moves and triggers no re-render
  // **Validates: Requirements 15.1**
  it("schedules one frame per batch of moves and never re-renders", () => {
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
    expect(view.container.querySelector(".hero__light")).not.toBeNull();

    fc.assert(
      fc.property(batchesArb, (batches) => {
        const commitsBefore = commits;
        for (const batch of batches) {
          const rafBefore = rafSpy.mock.calls.length;
          for (const m of batch) {
            fireEvent.pointerMove(hero, { clientX: m.x, clientY: m.y });
          }
          expect(rafSpy.mock.calls.length - rafBefore).toBe(1);
          expect(rafCallbacks).toHaveLength(1);
          rafCallbacks.shift()!(0);
        }
        expect(commits).toBe(commitsBefore);
      }),
      { numRuns: 100 },
    );
  });
});
