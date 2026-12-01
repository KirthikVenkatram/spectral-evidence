import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { validBundleArb } from "./arbitraries.js";
import { parseBundle, REMOVED_REASON, verifyManifest, withoutEvidence } from "./index.js";

describe("withoutEvidence single removal", () => {
  it("returns a valid bundle with an exact diff and does not mutate the input", () => {
    fc.assert(
      fc.property(validBundleArb({ minEvidence: 1 }), fc.nat(), (b, which) => {
        const snapshot = structuredClone(b);
        const removed = b.evidence[which % b.evidence.length]!;
        const r = withoutEvidence(b, removed.id);

        expect(b).toEqual(snapshot);
        expect(r.success).toBe(true);
        if (!r.success) return;

        expect(parseBundle(r.data).success).toBe(true);
        expect(verifyManifest(r.data)).toEqual({ ok: true });

        expect(r.data.evidence).toEqual(b.evidence.filter((e) => e.id !== removed.id));
        expect(r.data.manifest.entries).toEqual(b.manifest.entries.filter((e) => e.evidenceId !== removed.id));
        expect(r.data.missingEvidence).toEqual([...b.missingEvidence, { kind: removed.kind, reason: REMOVED_REASON }]);

        const { evidence: _e, manifest: _m, missingEvidence: _x, ...rest } = r.data;
        const { evidence: _e2, manifest: _m2, missingEvidence: _x2, ...before } = b;
        expect(rest).toEqual(before);
        expect(r.data.manifest.algorithm).toBe("sha256");
      }),
    );
  });

  it("does not share structure with the input", () => {
    fc.assert(
      fc.property(validBundleArb({ minEvidence: 2 }), (b) => {
        const r = withoutEvidence(b, b.evidence[0]!.id);
        if (!r.success) throw new Error("expected success");
        const snapshot = structuredClone(r.data);
        b.pod.labels["injected"] = "x";
        b.evidence[1]!.content += "!";
        expect(r.data).toEqual(snapshot);
      }),
    );
  });
});

describe("withoutEvidence repeated removal", () => {
  it("stays valid when items are removed one after another in any order", () => {
    fc.assert(
      fc.property(
        validBundleArb({ minEvidence: 1 }).chain((b) =>
          fc.record({ b: fc.constant(b), order: fc.shuffledSubarray(b.evidence.map((e) => e.id)) }),
        ),
        ({ b, order }) => {
          const snapshot = structuredClone(b);
          let current = b;
          order.forEach((id, step) => {
            const r = withoutEvidence(current, id);
            expect(r.success).toBe(true);
            if (!r.success) return;
            current = r.data;
            expect(parseBundle(current).success).toBe(true);
            expect(verifyManifest(current)).toEqual({ ok: true });
            expect(current.missingEvidence).toHaveLength(b.missingEvidence.length + step + 1);
          });
          expect(b).toEqual(snapshot);
        },
      ),
    );
  });

  it("can remove every item", () => {
    fc.assert(
      fc.property(validBundleArb({ minEvidence: 1 }), fc.infiniteStream(fc.nat()), (b, stream) => {
        let current = b;
        const picks = stream[Symbol.iterator]();
        while (current.evidence.length > 0) {
          const n = picks.next().value as number;
          const r = withoutEvidence(current, current.evidence[n % current.evidence.length]!.id);
          if (!r.success) throw new Error("expected success");
          current = r.data;
        }
        expect(parseBundle(current).success).toBe(true);
        expect(current.manifest.entries).toEqual([]);
        expect(current.missingEvidence).toHaveLength(b.missingEvidence.length + b.evidence.length);
      }),
    );
  });
});

describe("withoutEvidence unknown ID", () => {
  it("returns a failure result for any ID not in the bundle, without throwing or mutating", () => {
    fc.assert(
      fc.property(validBundleArb(), fc.oneof(fc.string(), fc.stringMatching(/^E\d{3}$/)), (b, id) => {
        fc.pre(!b.evidence.some((e) => e.id === id));
        const snapshot = structuredClone(b);
        const r = withoutEvidence(b, id);
        expect(r.success).toBe(false);
        if (!r.success) {
          expect(r.issues).toHaveLength(1);
          expect(r.issues[0]?.path).toBe("evidenceId");
          expect(r.issues[0]?.message).toContain(id);
        }
        expect(b).toEqual(snapshot);
      }),
    );
  });

  it("fails when an already removed ID is removed again", () => {
    fc.assert(
      fc.property(validBundleArb({ minEvidence: 1 }), fc.nat(), (b, which) => {
        const id = b.evidence[which % b.evidence.length]!.id;
        const first = withoutEvidence(b, id);
        if (!first.success) throw new Error("expected success");
        expect(withoutEvidence(first.data, id).success).toBe(false);
      }),
    );
  });
});
