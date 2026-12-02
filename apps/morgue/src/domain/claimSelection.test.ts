import { describe, expect, it } from "vitest";
import fc from "fast-check";
import { toggleClaim } from "./claimSelection.js";

const claimId = fc.string({ minLength: 1, maxLength: 12 });

describe("toggleClaim", () => {
  // Feature: morgue-ui, Property 10: Claim selection is an involution
  it("selecting then reactivating the same claim returns to none selected", () => {
    fc.assert(
      fc.property(claimId, (id) => {
        const selected = toggleClaim(null, id);
        expect(selected).toBe(id);
        expect(toggleClaim(selected, id)).toBeNull();
      }),
      { numRuns: 100 },
    );
  });

  // Feature: morgue-ui, Property 10: Claim selection is an involution
  it("toggling the same claim twice restores the original selection (null or that claim)", () => {
    fc.assert(
      fc.property(claimId, fc.boolean(), (id, startSelected) => {
        const start = startSelected ? id : null;
        expect(toggleClaim(toggleClaim(start, id), id)).toBe(start);
      }),
      { numRuns: 100 },
    );
  });

  it("selecting a different claim switches the selection", () => {
    expect(toggleClaim("C1", "C2")).toBe("C2");
  });
});
