import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { eventRecordArb } from "../arbitraries.js";
import type { CoreV1Event } from "../kubeClient.js";
import { mockKubeClient } from "../test-helpers.js";
import { captureEvents } from "./events.js";

const POD = "ghost-pod";
const NS = "haunted";

const iso = (v: unknown): string | null => {
  if (v === undefined || v === null) return null;
  const d = v instanceof Date ? v : new Date(v as string);
  return Number.isNaN(d.getTime()) ? null : d.toISOString().replace(/\.\d+Z$/, "Z");
};

/** Events pinned to one pod, unique by name; some have creationTimestamp removed. */
const eventsArb = fc
  .array(fc.tuple(eventRecordArb, fc.boolean()), { minLength: 1, maxLength: 12 })
  .map((pairs) => {
    const seen = new Set<string>();
    const out: CoreV1Event[] = [];
    for (const [e, dropCreation] of pairs) {
      const name = e.metadata?.name ?? "";
      if (seen.has(name)) continue;
      seen.add(name);
      out.push({
        ...e,
        metadata: { ...e.metadata, ...(dropCreation ? { creationTimestamp: undefined } : {}) },
        involvedObject: { ...e.involvedObject, kind: "Pod", name: POD },
      } as CoreV1Event);
    }
    return out;
  });

function expectedTimes(e: CoreV1Event): number | null {
  const f = iso(e.firstTimestamp);
  const l = iso(e.lastTimestamp);
  const t = iso(e.eventTime);
  const first = f === null && l === null && t === null ? iso(e.metadata?.creationTimestamp) : f;
  const times = [first, l, t].filter((x): x is string => x !== null).map((x) => Date.parse(x));
  return times.length === 0 ? null : Math.min(...times);
}

describe("captureEvents properties", () => {
  // Feature: collector, Property 7: Event ordering and timestamp fallback
  // **Validates: Requirements 6.5, 6.6, 6.7, 6.9**
  it("orders by earliest timestamp then name, falls back to creationTimestamp, omits undeterminable events", async () => {
    await fc.assert(
      fc.asyncProperty(eventsArb, async (events) => {
        const client = mockKubeClient({ listEvents: async () => events });
        const { evidence, missing } = await captureEvents(client, NS, { notFound: true }, POD);

        const determinable = events
          .map((e) => ({ name: e.metadata?.name ?? "", t: expectedTimes(e), e }))
          .filter((x): x is { name: string; t: number; e: CoreV1Event } => x.t !== null);
        const undeterminable = events.filter((e) => expectedTimes(e) === null);

        const expected = [...determinable].sort(
          (a, b) => a.t - b.t || (a.name < b.name ? -1 : a.name > b.name ? 1 : 0),
        );

        // Ordering and omission
        expect(evidence.map((i) => i.source.split("event/").pop())).toEqual(expected.map((x) => x.name));

        // Fallback: events with all three absent use creationTimestamp as firstTimestamp
        for (const item of evidence) {
          const name = item.source.split("event/").pop();
          const src = events.find((e) => e.metadata?.name === name)!;
          const content = JSON.parse(item.content) as { firstTimestamp: string | null };
          if (iso(src.firstTimestamp) === null && iso(src.lastTimestamp) === null && iso(src.eventTime) === null) {
            expect(content.firstTimestamp).toBe(iso(src.metadata?.creationTimestamp));
          }
        }

        // Omitted events are recorded as missing evidence of kind event
        const omitted = missing.filter((m) => m.kind === "event" && m.reason.includes("omitted"));
        expect(omitted).toHaveLength(undeterminable.length);
        for (const e of undeterminable) {
          expect(omitted.some((m) => m.reason.includes(e.metadata?.name ?? ""))).toBe(true);
        }
        expect(missing.every((m) => m.kind === "event")).toBe(true);
      }),
      { numRuns: 100 },
    );
  });
});
