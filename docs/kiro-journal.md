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

## 2026-12-02: `classifier` spec and `packages/classifier`

### Schema additions
- `validateCitations` was added to `packages/schema`, so the classifier and the later claim validator share one citation check.
- A new `@spectral/schema/testing` subpath exports the shared fast-check arbitraries. It includes forced-content arbitraries, which build evidence whose text is chosen by the test so quotes and redaction cases can be forced rather than found by chance. The main entry point does not import fast-check.

### Rule design decisions
- **Rollout rule is pair-based.** It compares a failure with the release that precedes it, so the claim can state the gap ("within N seconds") and cite both items. A single item cannot support that.
- **Deleted verdict versus claim.** The deleted-pod rule gives a verdict about the pod's state. The claims it makes stay separate and cite only what the evidence shows. The verdict is not treated as a claim.
- **Probe rule separates liveness from readiness.** Liveness failures can explain a kill. Readiness failures only remove the pod from service, so they are reported as warnings and do not explain a restart.
- **`classify` has a try/catch fallback.** `classify` wraps all rules in one try/catch. If any rule throws, it returns an empty result (verdict `UNKNOWN`, no claims, no `cannotEstablish` entries) instead of throwing. The failure is not recorded and the other rules' results are discarded. **Superseded** by the 2026-12-04 entry below: `classify` no longer has a global try/catch, and a throwing rule does not discard other rules' results.
- **The deleted rule excludes log items.** Logs from a deleted pod can be partial or stale, and quoting them would suggest a certainty the capture does not have.

### Fixture contradictions (Req 16.11)
The fixture tests disagreed with the requirement text in six places. In each case the expectation was adjusted to match what the fixture data supports. The classifier code was not bent to fit the old expectation.

1. **16.1, payments-worker rollout claim.** It also cites E009, a rollout item with a `changeCause` (Req 8.3). The test now asserts `[E001, E006, E007, E009]`.
2. **16.2, deleted-pod rollout claim.** It cites E006 and E007, not E005. The test asserts that set.
3. **16.9, removing E006 from deleted-pod.** The requirement expected the rollout claim to drop. It does not. E005 (readiness `Unhealthy` at 09:42:58Z) remains as a Warning. The older release v2.3.0, created 09:42:55Z, still gives "failures followed release v2.3.0 within 3 seconds", citing `[E005, E007]`. The test now asserts that claim.
4. **16.10, removing E006 from payments-worker.** The claim cites E001, E007 and E009 with the text "within 35 seconds". The test asserts that.
5. **16.4, probe-ghost removal.** The removed items are E008 and E009, and the remaining claim cites only E002. The test asserts that.
6. **deleted-pod `cannotEstablish`.** Some kinds appear more than once, each with a different reason. The test no longer assumes one entry per kind.

Fixtures are synthetic. No secrets or real cluster data are involved.
## 2026-12-03: classifier rollout ownership correction (task 12.5)
- The earlier pairing picked a release by timestamp across all ReplicaSets in the `rollout` item. That attributed failures to releases that did not own the pod, such as the older ReplicaSet `payments-worker-df9bb4dff` (v2.3.0). The "Fixture contradictions" entries 16.1, 16.2, 16.9 and 16.10 above were written against that pairing and are superseded by this entry.
- Ownership rule: only the Owning_ReplicaSet is read. Its name comes from `pod.ownerReferences` (kind `ReplicaSet`). For a `pod_deleted` bundle without owner references, a ReplicaSet `R` owns the pod when the pod name is `R` plus `-` plus a suffix with no further `-`. If the `rollout` item lists ReplicaSets and none owns the pod, the rule makes no claim and notes `rollout ownership could not be established`.
- Window rule: a Supporting_Failure counts when it falls in the inclusive window from the owning ReplicaSet's creation to creation + 600 seconds. A failure at creation + 601 or at creation - 1 does not count.
- Changed expected outputs (the claims cite the owning ReplicaSet's rollout item for the release name and `changeCause`; `payments-worker-df9bb4dff` is never quoted and no ownership note appears):
  - `grimstone-payments-worker`: "failures followed release v2.4.0 within 33 seconds", cites E009, E001, E006, E007. Without E006: "within 35 seconds", cites E009, E001, E007.
  - `grimstone-deleted-pod`: "failures followed release v2.4.0 within 0 seconds" (was "within 2 seconds"), cites E007, E005, E006. The 0 seconds comes from E005 at 09:42:58Z, the same second the owning ReplicaSet was created.
  - `grimstone-deleted-pod` without E006: "within 0 seconds", cites E007, E005. This replaces the earlier "release v2.3.0 within 3 seconds" claim, which came from the non-owning ReplicaSet.
  - `grimstone-deleted-pod` without E005: "within 2 seconds", cites E007, E006.
  - `grimstone-deleted-pod` without E005 and E006: no `rollout` claim.
- Fixtures are synthetic. No secrets or real cluster data are involved.
## 2026-12-04: classifier per-rule isolation
- `classify` no longer wraps everything in one try/catch. Each rule runs in its own try/catch inside `classifyWith` (`src/classify.ts`). A rule that throws loses only its own output (claim, verdict candidate, notes) and adds `rule <name> could not be evaluated` to `cannotEstablish`. The other rules' results are kept.
- Rules are listed as named rules in `src/rules/registry.ts` (`RULES`), and `classify` calls `classifyWith(bundle, RULES)`.
- Only rule execution is caught. `Findings.parse` errors still surface to the caller.
- This supersedes the earlier statement that `classify` returns an empty `UNKNOWN` result on any throw.
## 2026-12-02: node-memory quote names the condition
- The node-memory quote now names the `MemoryPressure` condition instead of quoting a bare status. A bare status quote (for example `"status": "True"`) also matches other node conditions, so it did not prove that MemoryPressure was the one cited.
- `design.md` now describes `src/rules/registry.ts` as built.
- Checkpoint 16: `pnpm -r build`, `typecheck` and `test` all pass.
## 2026-12-04: morgue UI redesign closing audit (tasks 16.2 and 16.3)
- **Decisions** (`.kiro/specs/morgue-ui-redesign/requirements.md`, Decisions): secondary `#9aa3b5` replaces muted for small text (muted `#6b7385` is 4.21:1 on the page colour and 3.93:1 on glass). Hypothesis opacity applies to the pill only. Burned cards move to "Gone". Burn buttons exist on every cited card and row. The ribbon shows the next-action text and never hints which evidence matters. Timeline events come from evidence only, each with a verbatim quote. The board is drawn in SVG. The button reads "Summon the answer". Hit areas are 44px without changing the visible box. The input is read-only. "Browse cases" scrolls and focuses. Digits and GOODBYE are dropped from the board.
- **Checks run:** typecheck, the morgue- **Checks run:** typecheck, the morgue- **Checks run:** typecheck, the morgue- **Checks run:** typecheck, the morgue- **Checks run:** typecheck, the morgue- **Checks run:** typecheck,  (design.md, "Audit results (Task 16.2)")** was a source comparison with the mockup, not a rendered one. CSS fixes: level pill case and spacing, headline pill minimum width, home preview pill size, lens float distance, certainty label alignment, NO colour on the dial, and `theme.css` as the first import in `main.tsx`.
- **Remaining differences:** YES/NO position in SVG; `drop-shadow` glow instead of `box-shadow`/`text-shadow` (letter glow slightly weaker); home preview omits the question line; float keyframe form; static ring on cited cards; chip border adds 2px; fact row padding for selection; meter labels in a 3-column grid; result ribbon is a column; evidence row is a toggle plus a Burn button; 44px targets come from `.hit` and are unverified in a browser; preview burn arrow inherits colour instead of muted.
- **Caption fix:** the home caption said "captured from a live kind cluster". The hosted app replays static synthetic bundles collected from a local kind demo cluster, so it now reads "N cases · captured from a local kind demo cluster". `HomeScreen.redesign.test.tsx` asserts the new text.
- **Not verified:** rendering, focus ring, rendered contrast, 44px hit areas, reduced motion and font loading in a browser.
