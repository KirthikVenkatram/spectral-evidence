# Kiro journal

## 2026-11-30: evidence-bundle spec and `packages/schema`

- Wrote the steering docs, then the `evidence-bundle` spec (requirements, design, tasks) before any code.
- Two spec changes during review shaped the code:
  - `probe-ghost` logs gained realistic `kube-probe` 404 lines, so the fixture timeline had to match `failureThreshold: 2` in `demo/haunted.yaml`. The logs show the requests and a clean shutdown. Only the events say the probe caused the kill.
  - `withoutEvidence` returns a result (`success` or `issues`) for an unknown ID instead of silently returning a copy, so the Evidence Challenge can never show a removal that did not happen.
- Implemented the schemas and helpers task by task and ran the tests after each task.
- Hashing uses `@noble/hashes` so the browser UI can verify bundles too.
- Property tests found one generator bug (invalid dates from `fc.date`). They found no bug in the schema code.
- Result: 108 tests pass across 7 files. `pnpm -r typecheck` and `pnpm -r build` are clean.
