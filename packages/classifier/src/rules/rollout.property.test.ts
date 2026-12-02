// Property tests for the rollout rule.
import { withoutEvidence, type EvidenceBundle } from "@spectral/schema";
import { forcedBundleArb } from "@spectral/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { OWNERSHIP_UNESTABLISHED_ENTRY } from "../cannotEstablish.js";
import { classify } from "../classify.js";
import { rolloutScenarioBundleArb } from "../test-arbitraries.js";
import { rolloutRule } from "./rollout.js";

const RUNS = { numRuns: 100 };

const scenarioBundleArb: fc.Arbitrary<EvidenceBundle> = rolloutScenarioBundleArb().map((s) => s.bundle);

/** Name of the ReplicaSet the claim attributes the release to: the quote of its first citation. */
const claimedName = (claim: { citations: { quote: string }[] }): string => claim.citations[0]!.quote;

describe("rollout rule under Evidence Challenge", () => {
  // Feature: classifier, Property 7: Rollout claim monotonicity and citation hygiene under challenge
  /** **Validates: Requirements 15.6, 15.7, 8.8, 8.9, 8.10, 8.13** */
  it("Property 7: a surviving rollout claim stays probable, keeps its owner and never cites the removed ID; unrelated removals keep it", () => {
    let withClaim = 0;
    let survived = 0;
    let vanished = 0;
    let removedCited = 0;
    let removedUnrelated = 0;

    fc.assert(
      fc.property(fc.oneof(forcedBundleArb(), scenarioBundleArb), fc.nat(), (bundle, pick) => {
        fc.pre(bundle.evidence.length > 0);
        const original = rolloutRule(bundle).result;

        // Half the time remove a cited item, so the removal path is exercised when a claim exists.
        const cited = [...new Set(original?.citations.map((c) => c.evidenceId) ?? [])];
        const id =
          cited.length > 0 && pick % 2 === 0
            ? cited[(pick >> 1) % cited.length]!
            : bundle.evidence[pick % bundle.evidence.length]!.id;

        const challenged = withoutEvidence(bundle, id);
        if (!challenged.success) throw new Error("expected withoutEvidence to succeed");
        const after = rolloutRule(challenged.data).result;

        if (original) withClaim += 1;
        if (original && cited.includes(id)) removedCited += 1;

        if (after) {
          expect(after.level).toBe("probable");
          expect(after.citations.length).toBeGreaterThan(0);
          expect(after.citations.map((c) => c.evidenceId)).not.toContain(id);
          // Removal never changes ownership: the attributed ReplicaSet is the same one.
          if (original) {
            expect(claimedName(after)).toBe(claimedName(original));
            survived += 1;
          }
        } else if (original) {
          // Claim disappeared: a lowering of claim rank.
          vanished += 1;
        }

        // Removing an item that is neither the release item nor a supporting failure keeps the claim.
        if (original && !cited.includes(id)) {
          removedUnrelated += 1;
          expect(after).toBeDefined();
        }
      }),
      RUNS,
    );

    // The property must actually have been exercised on rollout claims.
    expect(withClaim).toBeGreaterThan(0);
    expect(removedCited).toBeGreaterThan(0);
    expect(removedUnrelated).toBeGreaterThan(0);
    expect(survived + vanished).toBe(withClaim);
  });
});

describe("rollout claim arithmetic", () => {
  // Feature: classifier, Property 8: Rollout claim arithmetic and window
  /** **Validates: Requirements 8.3, 8.4, 8.6, 17.8** */
  it("Property 8: cited ids exist, seconds equal release-to-earliest-failure, and a failure is cited iff 0 <= d <= 600", () => {
    let withClaim = 0;
    let boundaryChecked = 0;

    fc.assert(
      fc.property(
        fc.oneof(
          forcedBundleArb().map((bundle) => ({ bundle, failures: undefined as Set<string> | undefined })),
          rolloutScenarioBundleArb().map(({ bundle, scenario }) => ({
            bundle,
            failures: new Set([...scenario.warningEvents, ...scenario.containerStatuses]),
          })),
        ),
        ({ bundle, failures }) => {
          const claim = classify(bundle).claims.find((c) => c.id === "rollout");
          if (!claim) return;
          withClaim += 1;

          const byId = new Map(bundle.evidence.map((e) => [e.id, e]));
          for (const c of claim.citations) expect(byId.has(c.evidenceId)).toBe(true);

          // Release time: the ReplicaSet named by the first citation, whose changeCause is quoted by the second.
          let releaseTime: number | undefined;
          const failureTimes: number[] = [];
          const releaseItemIds = new Set<string>();
          for (const c of claim.citations) {
            const item = byId.get(c.evidenceId)!;
            if (item.kind !== "rollout") {
              failureTimes.push(Date.parse(c.quote));
              continue;
            }
            releaseItemIds.add(item.id);
            const parsed = JSON.parse(item.content) as {
              replicaSets: { name: string; changeCause: string | null; creationTimestamp: string }[];
            };
            const rs = parsed.replicaSets.find((r) => r.name === claimedName(claim));
            expect(rs).toBeDefined();
            expect(rs!.changeCause).not.toBeNull();
            expect(claim.text).toContain(rs!.changeCause!);
            releaseTime = Date.parse(rs!.creationTimestamp);
          }

          expect(releaseTime).toBeDefined();
          expect(failureTimes.length).toBeGreaterThan(0);
          for (const t of failureTimes) expect(Number.isNaN(t)).toBe(false);

          const expected = Math.floor((Math.min(...failureTimes) - releaseTime!) / 1000);
          const match = /within (\d+) seconds/.exec(claim.text);
          expect(match).not.toBeNull();
          expect(Number(match![1])).toBe(expected);

          // Inclusive window: every generated failure is cited iff 0 <= d <= 600 from the release.
          if (failures) {
            const citedIds = new Set(claim.citations.map((c) => c.evidenceId));
            for (const item of bundle.evidence) {
              if (!failures.has(item.content)) continue;
              const parsed = JSON.parse(item.content) as {
                firstTimestamp?: string;
                state?: { terminated?: { finishedAt?: string } };
              };
              const stamp = parsed.firstTimestamp ?? parsed.state?.terminated?.finishedAt;
              const d = (Date.parse(stamp!) - releaseTime!) / 1000;
              expect(citedIds.has(item.id), `offset ${d} for ${item.id}`).toBe(d >= 0 && d <= 600);
              if (d === 0 || d === 600 || d === -1 || d === 601) boundaryChecked += 1;
            }
          }
        },
      ),
      RUNS,
    );

    expect(withClaim).toBeGreaterThan(0);
    expect(boundaryChecked).toBeGreaterThan(0);
  });
});

describe("rollout attribution", () => {
  // Feature: classifier, Property 9: Rollout claim names the owning ReplicaSet
  /** **Validates: Requirements 8.13, 8.14, 17.10** */
  it("Property 9: the attributed release is the owning ReplicaSet, never a decoy; unowned gives no claim", () => {
    let withClaim = 0;
    let unowned = 0;
    let decoyCases = 0;

    fc.assert(
      fc.property(rolloutScenarioBundleArb(), ({ bundle, scenario }) => {
        const findings = classify(bundle);
        const claim = findings.claims.find((c) => c.id === "rollout");

        if (scenario.ownership === "unowned") {
          unowned += 1;
          expect(claim).toBeUndefined();
          expect(findings.cannotEstablish).toContain(OWNERSHIP_UNESTABLISHED_ENTRY);
          return;
        }

        // Owner derived from the bundle itself: ownerReferences, else the pod-name prefix (`<owner>-<id>`).
        const ref = bundle.pod.ownerReferences.find((o) => o.kind === "ReplicaSet");
        const ownerName = ref ? ref.name : bundle.pod.name.slice(0, bundle.pod.name.lastIndexOf("-"));
        expect(ownerName).toBe(scenario.owner.name);
        if (scenario.decoys.length > 0) decoyCases += 1;

        // A supporting failure sits strictly inside the owner's window, so a claim exists iff the owner has a cause.
        if (scenario.owner.changeCause === null) {
          expect(claim).toBeUndefined();
          return;
        }
        expect(claim).toBeDefined();
        withClaim += 1;

        expect(claimedName(claim!)).toBe(ownerName);
        expect(claim!.text).toContain(scenario.owner.changeCause);
        for (const decoy of scenario.decoys) {
          expect(claim!.citations.map((c) => c.quote)).not.toContain(decoy.name);
          if (decoy.changeCause !== null) {
            expect(claim!.citations.map((c) => c.quote)).not.toContain(decoy.changeCause);
            expect(claim!.text).not.toContain(decoy.changeCause);
          }
        }
      }),
      RUNS,
    );

    expect(withClaim).toBeGreaterThan(0);
    expect(unowned).toBeGreaterThan(0);
    expect(decoyCases).toBeGreaterThan(0);
  });
});
