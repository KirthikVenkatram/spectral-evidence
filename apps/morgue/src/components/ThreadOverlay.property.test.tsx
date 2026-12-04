import fc from "fast-check";
import { describe, it, expect } from "vitest";
import { threadPath } from "./ThreadOverlay.js";

const coord = fc.integer({ min: -2000, max: 4000 });
const size = fc.integer({ min: 0, max: 1200 });

const rectArb = fc.record({ left: coord, top: coord, width: size, height: size });
const asRect = (r: { left: number; top: number; width: number; height: number }) =>
  ({ ...r, right: r.left + r.width, bottom: r.top + r.height }) as DOMRect;

describe("threadPath (property)", () => {
  // Feature: morgue-ui-seance-restyle, Property 5: Thread paths anchor to the claim's left edge and the card's right edge
  // **Validates: Requirements 13.8**
  it("starts at the claim's left port and ends at the card's right port", () => {
    fc.assert(
      fc.property(rectArb, rectArb, rectArb, (claimR, cardR, originR) => {
        const claim = asRect(claimR);
        const card = asRect(cardR);
        const origin = asRect(originR);
        const d = threadPath(claim, card, origin);

        const nums = d.match(/-?\d+(?:\.\d+)?(?:e[+-]?\d+)?/gi)!.map(Number);
        const startX = claim.left - origin.left;
        const startY = claim.top + claim.height / 2 - origin.top;
        const endX = card.right - origin.left;
        const endY = card.top + card.height / 2 - origin.top;

        expect(d.startsWith("M ")).toBe(true);
        expect(nums[0]).toBe(startX);
        expect(nums[1]).toBe(startY);
        expect(nums[nums.length - 2]).toBe(endX);
        expect(nums[nums.length - 1]).toBe(endY);
      }),
      { numRuns: 100 },
    );
  });
});
