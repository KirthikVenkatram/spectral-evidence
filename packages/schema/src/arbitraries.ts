import fc from "fast-check";
import type { EvidenceBundle } from "./bundle.js";
import type { EvidenceItem, MissingEvidence } from "./evidence.js";
import { hashContent } from "./hash.js";
import { EVIDENCE_KINDS, TIMINGS, TRIGGERS, type EvidenceKind } from "./primitives.js";

/** fast-check generators for valid bundles. Test-only. All strings are well-formed Unicode. */

const text = (minLength = 0) => fc.string({ unit: "grapheme", minLength, maxLength: 40 });

const isoTimestamp = fc
  .date({ min: new Date("2020-01-01T00:00:00Z"), max: new Date("2030-01-01T00:00:00Z"), noInvalidDate: true })
  .map((d) => d.toISOString());

const eventContent = fc
  .record({
    type: fc.constantFrom("Normal", "Warning"),
    reason: text(1),
    message: text(),
    first: fc.option(isoTimestamp, { nil: null }),
    last: fc.option(isoTimestamp, { nil: null }),
    time: fc.option(isoTimestamp, { nil: null }),
    anchor: isoTimestamp,
    count: fc.nat(20),
  })
  .map(({ type, reason, message, first, last, time, anchor, count }) => {
    const allNull = first === null && last === null && time === null;
    return JSON.stringify(
      { type, reason, message, count, firstTimestamp: allNull ? anchor : first, lastTimestamp: last, eventTime: time },
      null,
      2,
    );
  });

const evidenceItem = (id: string): fc.Arbitrary<EvidenceItem> =>
  fc
    .record({
      kind: fc.constantFrom(...EVIDENCE_KINDS),
      source: text(1),
      capturedAt: isoTimestamp,
      timing: fc.constantFrom(...TIMINGS),
      plain: text(),
      event: eventContent,
    })
    .map(({ kind, source, capturedAt, timing, plain, event }) => ({
      id,
      kind,
      source,
      capturedAt,
      timing,
      content: kind === "event" ? event : plain,
    }));

const label = fc.stringMatching(/^[a-z][a-z0-9.-]{0,15}$/);

const pod = fc.record({
  name: label,
  uid: fc.uuid(),
  node: fc.option(label, { nil: null }),
  labels: fc.dictionary(label, label, { maxKeys: 4 }),
  ownerReferences: fc.array(
    fc.record({ apiVersion: label, kind: label, name: label, uid: fc.uuid() }),
    { maxLength: 2 },
  ),
});

const missingEvidence: fc.Arbitrary<MissingEvidence> = fc.record({
  kind: fc.constantFrom(...EVIDENCE_KINDS),
  reason: text(1),
});

const IMAGE_PULL_KINDS: EvidenceKind[] = ["container_status", "previous_logs", "current_logs"];

/**
 * A valid bundle: unique evidence IDs in random order, a manifest derived with `hashContent`,
 * and missingEvidence that satisfies the image-pull rule.
 */
export function validBundleArb(opts: { minEvidence?: number; maxEvidence?: number } = {}): fc.Arbitrary<EvidenceBundle> {
  const { minEvidence = 0, maxEvidence = 8 } = opts;
  return fc
    .uniqueArray(fc.integer({ min: 0, max: 999 }), { minLength: minEvidence, maxLength: maxEvidence })
    .map((nums) => nums.map((n) => `E${String(n).padStart(3, "0")}`))
    .chain((ids) =>
      fc.record({
        evidence: fc.tuple(...ids.map(evidenceItem)) as fc.Arbitrary<EvidenceItem[]>,
        extraMissing: fc.array(missingEvidence, { maxLength: 4 }),
        trigger: fc.constantFrom(...TRIGGERS),
        bundleId: text(1),
        collectedAt: isoTimestamp,
        cluster: text(1),
        namespace: text(1),
        pod,
        redactedCount: fc.nat(1000),
        rulesVersion: text(1),
      }),
    )
    .map((r): EvidenceBundle => {
      const missing = [...r.extraMissing];
      if (r.trigger === "image_pull_failure") {
        for (const kind of IMAGE_PULL_KINDS) {
          if (!r.evidence.some((e) => e.kind === kind) && !missing.some((m) => m.kind === kind)) {
            missing.push({ kind, reason: "Container never started" });
          }
        }
      }
      return {
        schemaVersion: "1.0.0",
        bundleId: r.bundleId,
        collectedAt: r.collectedAt,
        cluster: r.cluster,
        namespace: r.namespace,
        pod: r.pod,
        trigger: r.trigger,
        evidence: r.evidence,
        missingEvidence: missing,
        manifest: {
          algorithm: "sha256",
          entries: r.evidence.map((e) => ({ evidenceId: e.id, sha256: hashContent(e.content) })),
        },
        redaction: { rulesVersion: r.rulesVersion, redactedCount: r.redactedCount },
      };
    });
}

// ---- one-character tampering ----

const POOL = [..."abcdefghijklmnopqrstuvwxyzABCDEFGHIJKLMNOPQRSTUVWXYZ0123456789 \n\"{}éß漢👻"];

export type Tamper = { op: "replace" | "insert" | "delete"; at: number; pick: number };

export const tamperArb: fc.Arbitrary<Tamper> = fc.record({
  op: fc.constantFrom("replace", "insert", "delete"),
  at: fc.nat(),
  pick: fc.nat(POOL.length - 1),
});

/** Change `content` by exactly one code point. The result always differs from the input. */
export function tamper(content: string, t: Tamper): string {
  const chars = [...content];
  if (chars.length === 0 || t.op === "insert") {
    chars.splice(chars.length === 0 ? 0 : t.at % (chars.length + 1), 0, POOL[t.pick]!);
  } else if (t.op === "delete") {
    chars.splice(t.at % chars.length, 1);
  } else {
    const i = t.at % chars.length;
    let next = POOL[t.pick]!;
    if (next === chars[i]) next = POOL[(t.pick + 1) % POOL.length]!;
    chars[i] = next;
  }
  return chars.join("");
}

// ---- structural mutation of arbitrary JSON ----

type Container = Record<string, unknown> | unknown[];

function containers(root: unknown): { parent: Container; key: string }[] {
  const out: { parent: Container; key: string }[] = [];
  const walk = (node: unknown) => {
    if (node === null || typeof node !== "object") return;
    const parent = node as Container;
    for (const key of Object.keys(parent)) {
      out.push({ parent, key });
      walk((parent as Record<string, unknown>)[key]);
    }
  };
  walk(root);
  return out;
}

/** Take a valid bundle as JSON, then delete one node or replace it with arbitrary JSON. */
export const mutatedBundleArb: fc.Arbitrary<unknown> = fc
  .tuple(validBundleArb({ minEvidence: 1 }), fc.nat(), fc.boolean(), fc.jsonValue())
  .map(([bundle, pick, remove, replacement]) => {
    const json = JSON.parse(JSON.stringify(bundle)) as Container;
    const spots = containers(json);
    const spot = spots[pick % spots.length]!;
    if (remove) {
      if (Array.isArray(spot.parent)) spot.parent.splice(Number(spot.key), 1);
      else delete spot.parent[spot.key];
    } else {
      (spot.parent as Record<string, unknown>)[spot.key] = replacement;
    }
    return json;
  });
