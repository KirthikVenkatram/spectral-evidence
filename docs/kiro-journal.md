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

## 2026-12-01: `grimstone-baseline-ready-fix` spec

- Root cause confirmed on both defects.
  - The embedded `payments-worker` script in `demo/grimstone/ravenbank.yaml` was corrupted (repeated `print` text, missing `class H` handler and listener). It failed with a `SyntaxError`, so the baseline pod never became ready and step (a) timed out.
  - Step (b) in `demo/grimstone/incident.sh` ran `annotate` and `set env` as two commands. The change-cause annotation landed on the old ReplicaSet, so step (f) showed "release v2.4.0" for both revisions. Step (b) is now one `kubectl patch`.
- Single full run (`reset.sh`, then `incident.sh`, no retries): exit status 0, total 76s. The step (a) duration was not timed separately. Step (f) history showed "release v2.3.0" for revision 1 and "release v2.4.0" for revision 2.
- Not checked: whether `python:3.12-alpine` was already cached on the node. The 76s total may or may not include an image pull, so it does not show cold-start timing.
- Changes are uncommitted. Raw cluster output is not kept in the repo.
