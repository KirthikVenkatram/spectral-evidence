import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { mutatedBundleArb, tamper, tamperArb, validBundleArb } from "./arbitraries.js";
import { parseBundle, verifyManifest } from "./index.js";

describe("generators", () => {
  it("produce bundles that parse and verify", () => {
    fc.assert(
      fc.property(validBundleArb(), (b) => {
        const r = parseBundle(b);
        expect(r.success, JSON.stringify(r)).toBe(true);
        expect(verifyManifest(b)).toEqual({ ok: true });
      }),
    );
  });
});

describe("round trip", () => {
  it("serialize then parseBundle returns an equal bundle for any valid bundle", () => {
    fc.assert(
      fc.property(validBundleArb(), (b) => {
        const r = parseBundle(JSON.parse(JSON.stringify(b)));
        expect(r.success).toBe(true);
        if (r.success) expect(r.data).toEqual(b);
      }),
    );
  });
});

describe("verifyManifest tampering", () => {
  it("fails when any evidence content changes by one character", () => {
    fc.assert(
      fc.property(validBundleArb({ minEvidence: 1 }), fc.nat(), tamperArb, (b, which, t) => {
        const copy = structuredClone(b);
        const i = which % copy.evidence.length;
        const item = copy.evidence[i]!;
        item.content = tamper(item.content, t);
        expect(item.content).not.toBe(b.evidence[i]!.content);
        expect(verifyManifest(copy)).toEqual({ ok: false, mismatches: [{ evidenceId: item.id, reason: "hash_mismatch" }] });
      }),
    );
  });
});

describe("parseBundle never throws", () => {
  it("returns a result for arbitrary input", () => {
    fc.assert(
      fc.property(fc.anything(), (input) => {
        const r = parseBundle(input);
        expect(typeof r.success).toBe("boolean");
      }),
    );
  });

  it("returns a result for arbitrary JSON and prototype-polluting keys", () => {
    fc.assert(
      fc.property(fc.jsonValue(), (input) => {
        expect(typeof parseBundle(input).success).toBe("boolean");
      }),
    );
    const polluted = JSON.parse('{"__proto__": {"x": 1}, "constructor": {"prototype": 1}}');
    expect(parseBundle(polluted).success).toBe(false);
  });

  it("returns a result for valid bundles with one node removed or replaced", () => {
    fc.assert(
      fc.property(mutatedBundleArb, (input) => {
        const r = parseBundle(input);
        expect(typeof r.success).toBe("boolean");
        if (!r.success) {
          expect(r.issues.length).toBeGreaterThan(0);
          for (const issue of r.issues) {
            expect(typeof issue.path).toBe("string");
            expect(typeof issue.message).toBe("string");
          }
        }
      }),
    );
  });
});

describe("evidence IDs are unique", () => {
  it("holds for every bundle that parseBundle accepts", () => {
    fc.assert(
      fc.property(fc.oneof(validBundleArb(), mutatedBundleArb), (input) => {
        const r = parseBundle(input);
        if (!r.success) return;
        const ids = r.data.evidence.map((e) => e.id);
        expect(new Set(ids).size).toBe(ids.length);
        const entryIds = r.data.manifest.entries.map((e) => e.evidenceId);
        expect([...entryIds].sort()).toEqual([...ids].sort());
      }),
    );
  });

  it("rejects a bundle where one ID is copied onto another item", () => {
    fc.assert(
      fc.property(validBundleArb({ minEvidence: 2 }), fc.nat(), fc.nat(), (b, a, shift) => {
        const copy = structuredClone(b);
        const i = a % copy.evidence.length;
        const j = (i + 1 + (shift % (copy.evidence.length - 1))) % copy.evidence.length;
        copy.evidence[j]!.id = copy.evidence[i]!.id;
        copy.manifest.entries = copy.evidence.map((e) => ({ evidenceId: e.id, sha256: "0".repeat(64) }));
        const r = parseBundle(copy);
        expect(r.success).toBe(false);
        if (!r.success) expect(r.issues.some((x) => x.message.startsWith("Duplicate evidence ID"))).toBe(true);
      }),
    );
  });
});
