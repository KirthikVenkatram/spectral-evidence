import fc from "fast-check";
import { describe, it } from "vitest";
import { expect } from "vitest";
import { logOutcomeArb, type LogOutcome } from "../arbitraries.js";
import { KubeApiError } from "../kubeClient.js";
import { buildPod, mockKubeClient, NAMESPACE } from "../test-helpers.js";
import { captureLogs } from "./logs.js";

const containerNameArb = fc.stringMatching(/^[a-z][a-z0-9-]{0,15}[a-z0-9]$/);

async function run(name: string, current: LogOutcome, previous: LogOutcome) {
  const pod = buildPod();
  pod.spec!.containers = [{ name, image: "busybox:1.36" }];
  const client = mockKubeClient({
    getPodLog: (_ns, _pod, _c, opts) => {
      const o = opts.previous ? previous : current;
      return o.kind === "error"
        ? Promise.reject(new KubeApiError(o.reason, 400))
        : Promise.resolve(o.body);
    },
  });
  return captureLogs(client, NAMESPACE, pod, 100);
}

describe("captureLogs properties", () => {
  // Feature: collector, Property 6: Log outcomes map to distinct, correctly-shaped records
  // **Validates: Requirements 5.3, 5.4, 5.5, 16.4**
  it("maps each log outcome to exactly one correctly-shaped record", async () => {
    await fc.assert(
      fc.asyncProperty(containerNameArb, logOutcomeArb, logOutcomeArb, async (name, current, previous) => {
        const { evidence, missing } = await run(name, current, previous);
        const cases = [
          { kind: "current_logs" as const, outcome: current },
          { kind: "previous_logs" as const, outcome: previous },
        ];
        expect(evidence.length + missing.length).toBe(2);

        for (const { kind, outcome } of cases) {
          const ev = evidence.filter((e) => e.kind === kind);
          const miss = missing.filter((m) => m.kind === kind);
          expect(ev.length + miss.length).toBe(1);
          if (outcome.kind === "non-empty") {
            expect(miss).toEqual([]);
            expect(ev[0]!.content).toBe(outcome.body);
          } else if (outcome.kind === "empty") {
            expect(ev).toEqual([]);
            expect(miss[0]!.reason).toBe(`container ${name} produced no output`);
          } else {
            expect(ev).toEqual([]);
            const prefix = `logs unavailable for container ${name}:`;
            expect(miss[0]!.reason.startsWith(prefix)).toBe(true);
            expect(miss[0]!.reason.slice(prefix.length)).toContain(outcome.reason);
          }
        }

        // Empty and error reasons never coincide for the same container name.
        const empties = missing.filter((m) => m.reason === `container ${name} produced no output`);
        const errors = missing.filter((m) => m.reason.startsWith(`logs unavailable for container ${name}:`));
        for (const e of empties) for (const u of errors) expect(e.reason).not.toBe(u.reason);
      }),
      { numRuns: 100 },
    );
  });
});
