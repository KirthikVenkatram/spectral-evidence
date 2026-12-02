import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { replicaSetAnnotationsArb } from "../arbitraries.js";
import { buildDeployment, buildReplicaSet, mockKubeClient, NAMESPACE } from "../test-helpers.js";
import { captureRollout } from "./rollout.js";

interface Entry {
  name: string;
  revision: number | null;
  changeCause: string | null;
}

const DEPLOYMENT = "grimstone-web";

describe("rollout properties", () => {
  // Feature: collector, Property 8: Rollout ordering and change-cause default
  it("orders ReplicaSets newest revision first and defaults changeCause to null", async () => {
    // **Validates: Requirements 8.5, 8.6**
    await fc.assert(
      fc.asyncProperty(fc.array(replicaSetAnnotationsArb, { minLength: 1, maxLength: 12 }), async (annots) => {
        const replicaSets = annots.map((a, i) =>
          buildReplicaSet({ name: `rs-${i}`, revision: a.revision, changeCause: a.changeCause }),
        );
        const client = mockKubeClient({
          getDeployment: () => Promise.resolve(buildDeployment({ name: DEPLOYMENT })),
          listReplicaSetsOwnedBy: () => Promise.resolve(replicaSets),
        });

        const result = await captureRollout(client, NAMESPACE, { notFound: true }, DEPLOYMENT);
        expect(result.evidence).toHaveLength(1);
        const content = JSON.parse(result.evidence[0]!.content) as { replicaSets: Entry[] };
        const out = content.replicaSets;
        expect(out).toHaveLength(annots.length);

        // Numeric, newest first; entries without a revision come last.
        const revs = out.map((e) => e.revision);
        const firstNull = revs.indexOf(null);
        const numeric = firstNull === -1 ? revs : revs.slice(0, firstNull);
        const tail = firstNull === -1 ? [] : revs.slice(firstNull);
        expect(tail.every((r) => r === null)).toBe(true);
        for (let i = 1; i < numeric.length; i++) {
          expect(numeric[i - 1]!).toBeGreaterThanOrEqual(numeric[i]!);
        }

        // changeCause matches the annotation, and is null when absent.
        for (const e of out) {
          const src = annots[Number(e.name.slice(3))]!;
          expect(e.changeCause).toBe(src.changeCause ?? null);
          if (src.changeCause === null) expect(e.changeCause).toBeNull();
        }
      }),
      { numRuns: 100 },
    );
  });
});
