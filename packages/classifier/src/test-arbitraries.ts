// Test-only helpers for classifier property tests (Requirements 17.6, 17.7, 19.7).
// Excluded from the build (tsconfig.build.json) and from the Boundary_Test scan (test-*.ts).
import type { EvidenceBundle } from "@spectral/schema";
import {
  forcedBundleArb,
  rolloutScenarioArb,
  validBundleArb,
  withRolloutScenario,
  type RolloutScenario,
} from "@spectral/schema/testing";
import fc from "fast-check";
import { expect } from "vitest";
import type { Findings } from "./findings.js";

/**
 * Bundles whose generated evidence includes OOM, exit 137, liveness Unhealthy, Killing,
 * `kube-probe` 404 logs, image pull, rollout and node-condition items, so Rules fire.
 * Weighted toward forced content, with some plain valid bundles mixed in for the no-signal cases.
 */
export function classifierBundleArb(
  opts: { minEvidence?: number; maxEvidence?: number } = {},
): fc.Arbitrary<EvidenceBundle> {
  return fc.oneof(
    { arbitrary: forcedBundleArb(opts), weight: 4 },
    { arbitrary: validBundleArb(opts), weight: 1 },
  );
}

/**
 * A valid bundle extended with a rollout ownership scenario: the `rollout` item, boundary-offset
 * failures, decoy ReplicaSets, and the pod name, owner references and trigger that give the owner.
 * Returned with its scenario descriptor `{ owner, decoys, ownership }` for comparison with claims.
 */
export function rolloutScenarioBundleArb(
  opts: { minEvidence?: number; maxEvidence?: number } = {},
): fc.Arbitrary<{ bundle: EvidenceBundle; scenario: RolloutScenario }> {
  return fc
    .tuple(validBundleArb({ maxEvidence: 4, ...opts }), rolloutScenarioArb)
    .map(([base, scenario]) => ({ bundle: withRolloutScenario(base, scenario), scenario }));
}

/** Counts generated cases and cases with non-empty claims, across a whole property run. */
export type ClaimsTracker = { cases: number; nonEmpty: number };

export function newClaimsTracker(): ClaimsTracker {
  return { cases: 0, nonEmpty: 0 };
}

/** Call once per generated case with the Findings produced for it. */
export function trackClaims(tracker: ClaimsTracker, findings: Pick<Findings, "claims">): void {
  tracker.cases++;
  if (findings.claims.length > 0) tracker.nonEmpty++;
}

/** Asserts at least one generated case had a non-empty `claims` array (17.7). Call after `fc.assert`. */
export function assertSomeNonEmptyClaims(tracker: ClaimsTracker): void {
  expect(tracker.cases, "property generated no cases").toBeGreaterThan(0);
  expect(tracker.nonEmpty, "no generated case produced non-empty claims").toBeGreaterThan(0);
}
