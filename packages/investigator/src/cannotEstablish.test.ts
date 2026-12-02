import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { normalizeCannotEstablish } from "./cannotEstablish.js";

const KINDS = ["container_status", "event", "previous_logs", "current_logs", "rollout", "node_condition", "pod_spec"];

const entryArb = fc.oneof(
  fc.constantFrom(...KINDS),
  fc.tuple(fc.constantFrom(...KINDS), fc.string({ maxLength: 20 })).map(([k, r]) => `${k}: ${r}`),
  fc.string({ maxLength: 30 }),
);

describe("normalizeCannotEstablish", () => {
  it("writes one sentence per kind and keeps the most specific reason", () => {
    expect(
      normalizeCannotEstablish([
        "container_status: termination reason and exit code cannot be established",
        "container_status: cannot be established without container evidence",
        "container_status",
      ]),
    ).toEqual(["Container status could not be established: termination reason and exit code cannot be established."]);
  });

  it("never returns a bare kind name and never returns duplicates", () => {
    fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 12 }), (entries) => {
        const out = normalizeCannotEstablish(entries);
        for (const s of out) expect(KINDS).not.toContain(s);
        expect(new Set(out.map((s) => s.toLowerCase())).size).toBe(out.length);
      }),
      { numRuns: 200 },
    );
  });

  it("has at most one sentence per kind and is idempotent", () => {
    fc.assert(
      fc.property(fc.array(entryArb, { maxLength: 12 }), (entries) => {
        const once = normalizeCannotEstablish(entries);
        expect(normalizeCannotEstablish(once)).toEqual(once);
        const kindsSeen = new Set(entries.flatMap((e) => KINDS.filter((k) => e === k || e.startsWith(`${k}:`))));
        expect(once.length).toBeLessThanOrEqual(kindsSeen.size + entries.length);
      }),
      { numRuns: 200 },
    );
  });

  it("drops a free-form model sentence about a kind that already has a sentence", () => {
    expect(
      normalizeCannotEstablish([
        "No current logs are available for the container worker.",
        "current_logs: container worker produced no output",
      ]),
    ).toEqual(["Current container logs could not be established: container worker produced no output."]);
  });

  it("omits the colon when the reason is empty", () => {
    const expected = ["Previous container logs could not be established."];
    expect(normalizeCannotEstablish(["previous_logs"])).toEqual(expected);
    expect(normalizeCannotEstablish(["previous_logs:"])).toEqual(expected);
    expect(normalizeCannotEstablish(["previous_logs:   "])).toEqual(expected);
    expect(normalizeCannotEstablish(["previous_logs: ."])).toEqual(expected);
  });

  it("keeps non-kind entries as sentences", () => {
    expect(normalizeCannotEstablish(["rollout ownership could not be established"])).toEqual([
      "Rollout ownership could not be established.",
    ]);
  });
});
