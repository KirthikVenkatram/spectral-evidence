# Tasks: evidence-bundle

- [x] 1. Scaffold `packages/schema`
  - Create `package.json` (name `@spectral/schema`, ESM, scripts `build`, `test`, `typecheck`), strict `tsconfig.json` and Vitest config.
  - Add deps with pnpm: `zod`, `@noble/hashes`; dev: `vitest`, `fast-check`, `typescript`.
  - _Requirements: 6.4_

- [x] 2. Primitives and evidence schemas
  - [x] 2.1 Implement `EvidenceId`, `IsoTimestamp`, enums in `primitives.ts`.
  - [x] 2.2 Implement `EvidenceItem`, `MissingEvidence` in `evidence.ts`.
  - [x] 2.3 Implement event-content validation with absolute-timestamp rules.
  - [x] 2.4 Unit tests: `"5m"` timestamp, all-null timestamps, invalid JSON, valid event.
  - _Requirements: 2, 3, 7_

- [x] 3. EvidenceBundle schema
  - [x] 3.1 Implement `EvidenceBundle` with `z.strictObject`.
  - [x] 3.2 Add cross-field rules: unique evidence IDs, one-to-one manifest, image-pull missing-kind rule.
  - [x] 3.3 Unit tests: image-pull bundle with and without recorded missing kinds; event-only cause bundle; no required kinds.
  - _Requirements: 1, 8, 9_

- [x] 4. Claim and Answer schemas
  - [x] 4.1 Implement `Claim` (at least one citation) and `Answer`.
  - [x] 4.2 Add refinements: `silent` implies no claims; unique claim IDs.
  - [x] 4.3 Unit tests for each rule.
  - _Requirements: 4, 5_

- [x] 5. Helpers
  - [x] 5.1 Implement `hashContent` with `@noble/hashes`.
  - [x] 5.2 Implement `parseBundle` returning a typed result and never throwing.
  - [x] 5.3 Implement `verifyManifest` with per-item mismatch reasons.
  - [x] 5.4 Implement `withoutEvidence` in `challenge.ts` (returns a result; new bundle, no mutation, no renumbering; unknown ID returns a failure result).
  - [x] 5.5 Unit tests for `withoutEvidence`: removes item and manifest entry, appends the missing entry, leaves other fields unchanged, unknown ID returns a failure result with an `evidenceId` issue, image-pull bundle stays valid.
  - [x] 5.6 Export everything from `src/index.ts`.
  - _Requirements: 6_

- [x] 6. Fixtures
  - [x] 6.1 Confirm `fixtures/oom-ghost.json`, `probe-ghost.json`, `image-ghost.json` exist (already generated).
  - [x] 6.2 Add a test that every file in `fixtures/` passes `parseBundle` and `verifyManifest`.
  - [x] 6.3 Add a test pinning each fixture's scenario (OOMKilled 137; image-pull missing kinds; `probe-ghost` exit 0 with `kube-probe` 404 lines in `previous_logs` and the probe cause stated only in `Unhealthy`/`Killing` events).
  - _Requirements: 10_

- [x] 7. Property-based tests
  - [x] 7.1 Write `validBundleArb` in `arbitraries.ts`.
  - [x] 7.2 Round-trip property.
  - [x] 7.3 One-character tamper property for `verifyManifest`.
  - [x] 7.4 `parseBundle` never throws on arbitrary input.
  - [x] 7.5 Unique-ID property, including the duplicate-ID rejection case.
  - [x] 7.6 `withoutEvidence` single-removal property (valid result, exact diff, no mutation).
  - [x] 7.7 `withoutEvidence` repeated-removal property (any order, down to an empty bundle) and unknown-ID failure property.
  - _Requirements: 11_

- [x] 8. Final check
  - Run `pnpm -r typecheck` and `pnpm -r test --run`. Fix failures.
  - Add a journal entry to `docs/kiro-journal.md`.
