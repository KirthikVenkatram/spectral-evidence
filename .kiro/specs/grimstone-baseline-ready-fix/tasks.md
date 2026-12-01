# Implementation Plan

Scope notes:
- Two defects are fixed. Defect 1: the `payments-worker` embedded script in `demo/grimstone/ravenbank.yaml` is corrupted. A candidate fix for it is already in the working tree (uncommitted). Defect 2: `demo/grimstone/incident.sh` step (b) sets the change-cause annotation and `ALLOC_MB=300` in two commands, so step (f) shows "release v2.4.0" for both revisions. Step (b) becomes one `kubectl patch` (task 3.2).
- The root cause of defect 1 is confirmed, so no cluster reproduction of HEAD is planned. The exploration task uses static checks only (`ast.parse` and a read of step (b)).
- Cluster commands run only against context `kind-spectral-evidence`, and only in the single full run in task 3.3. Nothing in this document has been executed.
- Code references use block names as in `design.md` (the `worker` container `command` block in `ravenbank.yaml`, and step (b) in `incident.sh`), not line numbers.
- The design records that property-based testing does not fit a fixed manifest and shell script. The Property 1 and Property 2 tasks below are scripted checks (static checks, structural diff, one full run) and do not use fast-check.
- Save evidence (captured output, `describe`, `logs`) under a scratch directory outside the repo, or in `docs/kiro-journal.md` as summaries only. Do not commit raw cluster output.

- [x] 1. Write bug condition exploration test (static checks on HEAD)
  - **Property 1: Bug Condition** - HEAD script is invalid and step (b) is two commands
  - **CRITICAL**: This test MUST FAIL on unfixed code. Failure confirms the bug exists.
  - **DO NOT attempt to fix the test or the code when it fails**
  - **NOTE**: The test encodes the expected behavior. It validates the fix when it passes after implementation.
  - **GOAL**: Show both defects cheaply on the committed files. The root cause is confirmed, so no cluster run is needed here.
  - **Scoped approach**: The bug is deterministic, so scope the checks to the HEAD files.
  - Bug Condition: `isBugCondition(X)` is true when `NOT parsesAsValidPython(X.embeddedScript) OR NOT servesHttp200OnGet(X.embeddedScript, 8080) OR NOT appliedInSinglePatch(X.stepB, "change-cause", "ALLOC_MB=300")`.
  - Expected behavior asserted: the script parses, and step (b) is one `kubectl patch` that sets the change-cause annotation and `ALLOC_MB=300` together.
  - Static checks (no cluster, no code edits):
    - Extract the `worker` container `command` script from `git show HEAD:demo/grimstone/ravenbank.yaml` and run `ast.parse` with Python 3.12. Expect `SyntaxError`.
    - Read step (b) of `git show HEAD:demo/grimstone/incident.sh`. Expect separate `annotate` and `set env` commands and no `patch` command.
  - **EXPECTED OUTCOME**: Test FAILS (this is correct and proves the bug exists).
  - Document counterexamples (for example "HEAD script: `SyntaxError` on the garbled `print` line" and "HEAD step (b): `annotate` and `set env` as two commands").
  - If the HEAD script parses cleanly, the root cause is refuted. Stop and re-open `design.md` before continuing.
  - Mark the task complete when the checks are run and the failure is documented.
  - _Requirements: 1.1, 1.2, 1.3, 1.4, 1.5_

- [x] 2. Write preservation property tests (BEFORE implementing fix)
  - **Property 2: Preservation** - Everything outside the embedded script and step (b)
  - **IMPORTANT**: Follow observation-first methodology.
  - Non-bug condition: every manifest field and script step other than the `payments-worker` embedded script and step (b).
  - Observe on HEAD (unfixed) and record:
    - Parsed `ravenbank.yaml`: `resources.limits.memory: 128Mi`, `ALLOC_MB` is `"50"`, Deployment annotation `release v2.3.0`, `payments-worker` Service on port 8080, image, `readinessProbe` (`httpGet /` on 8080, `periodSeconds: 2`), and `checkout-api` polling `http://payments-worker:8080`.
    - `incident.sh`: the `kind-spectral-evidence` context check, `ALLOC_MB` value `300` in step (b), the deploy of `cryptcoffee.yaml` and `namespaces.yaml`, and steps (a), (c), (d), (e) and (f), including the 30-second wait and the OOMKilled pod deletion.
    - `reset.sh`, `cryptcoffee.yaml`, `namespaces.yaml` content hashes.
  - Write a scripted check (YAML parse plus `git diff` assertions) that for HEAD and the working tree:
    - All values above are equal.
    - `git diff --stat` lists only `demo/grimstone/ravenbank.yaml` and `demo/grimstone/incident.sh`. The `ravenbank.yaml` hunk is limited to the `worker` `command` block. The `incident.sh` hunk is limited to step (b).
    - No secrets, tokens or account IDs appear in the changed lines (synthetic-only data).
  - Run the field-value assertions against HEAD.
  - **EXPECTED OUTCOME**: Field-value checks PASS on HEAD (baseline confirmed). The diff-scope check runs again in task 3.4 after the changes exist.
  - Mark the task complete when the checks are written, run, and passing on HEAD.
  - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

- [x] 3. Fix baseline readiness and rollout history in the Grimstone demo

  - [x] 3.1 Validate and finalize the candidate fix in `ravenbank.yaml`
    - Review `git diff -- demo/grimstone/ravenbank.yaml` and confirm the candidate in the `worker` `command` block:
      - Prints `payments-worker starting, holding {mb} MB` once, as one valid line.
      - Defines `class H(http.server.BaseHTTPRequestHandler)` with `do_GET` returning 200, ending headers, writing `b"ok"`, and a no-op `log_message`.
      - Ends with `http.server.HTTPServer(("", 8080), H).serve_forever()`.
    - Leave unchanged: `image`, `env ALLOC_MB=50`, `ports`, `readinessProbe`, `memory: 128Mi`, the Deployment annotation `release v2.3.0`, the Service, `checkout-api`.
    - Local validation (no cluster):
      - Extract the working-tree script and run `ast.parse` with Python 3.12. Expect success.
      - Run it with `ALLOC_MB=50`. Assert the start-up line is printed, `GET /` returns 200 with body `ok`, and no access log lines are written.
    - Contingent only: if the single run in task 3.3 fails on baseline readiness, re-hypothesize from the saved pod log and adjust probe timing or baseline memory headroom. Never change step (b) values (`128Mi`, `ALLOC_MB=300`).
    - Commit the change only when the user asks for it.
    - _Bug_Condition: isBugCondition(X) where NOT parsesAsValidPython(X.embeddedScript) OR NOT servesHttp200OnGet(X.embeddedScript, 8080)_
    - _Expected_Behavior: payments_worker_ready WITHIN 180s AND step_b_executed AND exit_status = 0 (design Property 1)_
    - _Preservation: 128Mi limit, ALLOC_MB=50 baseline, release v2.3.0, Service, checkout-api (design Property 2)_
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 3.1, 3.3_

  - [x] 3.2 Change `incident.sh` step (b) to a single `kubectl patch`
    - Replace the `kubectl annotate` and `kubectl set env` commands in step (b) with one patch, as in the design (Change 2):
      ```
      k -n "$RB" patch deploy/payments-worker --type=strategic -p \
        '{"metadata":{"annotations":{"kubernetes.io/change-cause":"release v2.4.0"}},"spec":{"template":{"spec":{"containers":[{"name":"worker","env":[{"name":"ALLOC_MB","value":"300"}]}]}}}}'
      ```
    - Put the annotation in the Deployment `metadata.annotations`, matching how step (a) sets `release v2.3.0`. Do not put it in `spec.template.metadata.annotations`.
    - Name the container `worker` and the variable `ALLOC_MB` so the strategic merge updates them by name and adds no duplicate.
    - Keep `ALLOC_MB` as the string `"300"`. Do not touch the 128Mi limit.
    - Leave unchanged: the `echo` text of step (b), the context check, steps (a), (c), (d), (e), (f), and the rest of the script.
    - Local validation (no cluster):
      - Run `bash -n demo/grimstone/incident.sh`.
      - Parse the JSON payload and assert it sets `metadata.annotations["kubernetes.io/change-cause"]` to `release v2.4.0` and container `worker` env `ALLOC_MB` to `"300"`.
      - Assert `incident.sh` has no separate `annotate` or `set env` call for these values.
    - Commit the change only when the user asks for it.
    - _Bug_Condition: isBugCondition(X) where NOT appliedInSinglePatch(X.stepB, "change-cause", "ALLOC_MB=300")_
    - _Expected_Behavior: step (f) shows release v2.3.0 for revision 1 and release v2.4.0 for revision 2 (design Property 1)_
    - _Preservation: ALLOC_MB=300 under the 128Mi limit, rest of incident.sh unchanged (design Property 2)_
    - _Requirements: 1.5, 2.5, 2.6, 3.1, 3.2_

  - [x] 3.3 Verify bug condition exploration test now passes (one full run)
    - **Property 1: Expected Behavior** - baseline is ready, the incident fires, and history is correct
    - **IMPORTANT**: Re-run the SAME checks from task 1 against the working tree, then do the single full run. Do NOT write new checks.
    - Static: `ast.parse` on the working-tree script succeeds, and step (b) is one `kubectl patch`.
    - Full run against context `kind-spectral-evidence` only: confirm the context exists, then run `./demo/grimstone/reset.sh` once and `./demo/grimstone/incident.sh` once. No retries, no manual cleanup, no timeout changes.
    - Capture the output to a file (for example `./demo/grimstone/incident.sh 2>&1 | tee <scratch>/run.log`) and record `${PIPESTATUS[0]}`.
    - Pass criteria, all in that one run:
      - `incident.sh` exits 0.
      - Step (a) `rollout status` completes within 180s, and step (b) runs.
      - Step (c) output contains `OOMKilled observed.`
      - checkout-api shows ERROR lines. Check externally and read-only, for example `kubectl --context kind-spectral-evidence -n tenant-ravenbank logs deploy/checkout-api`, and expect at least one `ERROR upstream payments-worker` line. Do not change `incident.sh` for this check.
      - Step (f) output lists revision 1 with "release v2.3.0" and revision 2 with "release v2.4.0", and neither string appears on the other revision.
    - Read-only cross-checks after the run:
      - Each ReplicaSet's `kubernetes.io/change-cause` and `deployment.kubernetes.io/revision` (`kubectl get rs -n tenant-ravenbank -l app=payments-worker -o jsonpath=...`) agree with the history.
      - The baseline pod log (from the captured output or `kubectl logs --previous` on the pod where available) contains `payments-worker starting, holding 50 MB` with no traceback, and baseline restarts were 0 before step (b).
    - Record, do not gate on: whether `python:3.12-alpine` was cached, and the step (a) duration.
    - On failure: save the captured output, `kubectl describe pod` and `kubectl logs --previous` for the failing step, then stop and re-hypothesize.
    - **EXPECTED OUTCOME**: Test PASSES (confirms both defects are fixed).
    - _Requirements: 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7_

  - [x] 3.4 Verify preservation tests still pass
    - **Property 2: Preservation** - Everything outside the embedded script and step (b)
    - **IMPORTANT**: Re-run the SAME checks from task 2. Do NOT write new ones.
    - Re-run the YAML field assertions, the diff-scope assertion and the synthetic-data check against the working tree.
    - Using the run from task 3.3, confirm:
      - The 30-second wait and the OOMKilled pod deletion in steps (d) and (e) ran.
      - `tenant-cryptcoffee` `storefront` rollout completed in step (a) and its pods stay Running after step (e).
    - **EXPECTED OUTCOME**: Tests PASS (confirms no regressions).
    - _Requirements: 3.1, 3.2, 3.3, 3.4, 3.5, 3.6_

  - [x] 3.5 Check preservation of the 128Mi limit and ALLOC_MB=300 OOMKilled
    - **Property 2: Preservation** - Step (b) incident behavior
    - Confirm `git diff` shows no change to `memory: 128Mi` in `ravenbank.yaml`, and that `ALLOC_MB` value `300` is still set in step (b) of `incident.sh`.
    - Using the run from task 3.3, read the `payments-worker` pod spec after step (b), read-only. Assert `resources.limits.memory` is `128Mi` and `ALLOC_MB` is `300`.
    - Assert the new pod's last state shows `reason: OOMKilled` (exit code 137 if the pod still exists) and that readiness never passed for it. Step (c) printing `OOMKilled observed.` in the run covers the same fact.
    - Confirm the collector can still capture the OOMKilled pod and the revision history from `tenant-ravenbank` with read-only access only (no cluster mutation by the collector). Do this by read-only `kubectl get` or `describe` of the same objects, not by changing the collector.
    - **EXPECTED OUTCOME**: Limit stays 128Mi, `ALLOC_MB=300` is OOMKilled in the run, and the evidence is readable with read-only commands.
    - _Requirements: 3.1, 3.2, 3.5_

- [x] 4. Checkpoint - Ensure all tests pass
  - Confirm: task 1 failures documented on HEAD, task 2 and 3.4 pass, task 3.3 passes in its single run, task 3.5 passes.
  - Add a short entry to `docs/kiro-journal.md` with the root cause result, the single-run outcome (exit status, step (a) duration, step (f) history), and the cold-image observation.
  - Ask the user if questions arise, including whether to commit the changes.
