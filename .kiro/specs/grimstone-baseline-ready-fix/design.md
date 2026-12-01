# Grimstone Baseline Ready Fix Bugfix Design

## Overview

`demo/grimstone/incident.sh` has two defects.

1. **Baseline never ready.** The committed `ravenbank.yaml` has a corrupted embedded Python script (a `print` statement repeated mid-line and the `class H` handler missing). Diagnostics confirmed the symptom chain: the `payments-worker` pod ends in CrashLoopBackOff with exit code 1, and the container log shows a `SyntaxError` from the garbled `print` line. Nothing listens on port 8080, the readiness probe fails, and `rollout status --timeout=180s` exits non-zero under `set -e`. Step (b) never runs.
2. **Wrong rollout history.** Step (f) shows "release v2.4.0" for both revisions. Step (b) runs `kubectl annotate` and `kubectl set env` as two separate commands. The annotate lands on the old ReplicaSet (see Hypothesized Root Cause). The fix replaces both commands with one `kubectl patch`.

The working tree already holds an uncommitted candidate fix for defect 1: `ravenbank.yaml` restores the `print` call and defines `class H` (GET returns 200 and body `ok`, `log_message` silenced) followed by `HTTPServer(("", 8080), H).serve_forever()`. Defect 2 needs a change in `incident.sh` step (b) only. This phase does not edit code or run cluster commands. The design defines the changes and how a later phase verifies them with one full `reset.sh` then `incident.sh` run.

Scope boundaries:
- Step (b) keeps the 128Mi limit and `ALLOC_MB=300`. Neither value changes.
- The root cause of defect 1 is treated as confirmed. The plan keeps only a lightweight static check (an `ast.parse` of the HEAD script and of the candidate script), not a cluster re-diagnosis.
- Verification is one run, not repeated cycles.

## Glossary

- **Bug_Condition (C)**: Either the `payments-worker` embedded script is not valid Python or does not answer GET `/` on port 8080 with 200, or step (b) does not set the change-cause annotation and `ALLOC_MB=300` in one `kubectl patch`.
- **Property (P)**: After one `reset.sh` then `incident.sh` run, `payments-worker` becomes ready within 180s, step (b) runs, step (c) reports `OOMKilled observed.`, checkout-api logs show ERROR lines, step (f) shows "release v2.3.0" for revision 1 and "release v2.4.0" for revision 2, and `incident.sh` exits 0.
- **Preservation**: Behavior outside the embedded script and step (b) must stay as is. That covers the 128Mi limit, the `ALLOC_MB=50` baseline, the "release v2.3.0" annotation, the Service, `checkout-api`, `cryptcoffee.yaml`, `namespaces.yaml`, the context check, the OOM outcome of step (b), and steps (d) and (e).
- **Candidate fix**: The uncommitted working-tree change to the `payments-worker` `command` block in `ravenbank.yaml` (visible with `git diff -- demo/grimstone/ravenbank.yaml`).
- **change-cause**: The `kubernetes.io/change-cause` annotation. `kubectl rollout history` reads it from each ReplicaSet's metadata annotations, not from the Deployment.
- **Deployment annotation**: `metadata.annotations` on the Deployment object. It is the source the Deployment controller copies to ReplicaSets. It is distinct from `spec.template.metadata.annotations`, which are applied to pods.
- **New ReplicaSet / old ReplicaSet**: The ReplicaSet whose pod template matches the Deployment's current template, and the ReplicaSets that no longer match.
- **Clean state**: No `tenant-ravenbank` or `tenant-cryptcoffee` namespace exists. `reset.sh` produces it by deleting both namespaces.
- **embeddedScript**: The Python source in the `command` block of the `worker` container in `ravenbank.yaml`.

## Bug Details

### Bug Condition

Defect 1 manifests when step (a) applies a `ravenbank.yaml` whose embedded script cannot start and serve port 8080. In the committed file the `print(f"payments-worker starting, ...")` text is repeated mid-line, which breaks the line and the code after it, and the `class H` definition is missing. The container exits with code 1 at startup, and the readiness probe (`httpGet /` port 8080, `periodSeconds: 2`) never succeeds.

Defect 2 manifests when step (b) applies the change-cause annotation and the env change as two separate API writes. The first write changes only the Deployment annotation. The second changes the pod template.

**Formal Specification:**
```
FUNCTION isBugCondition(X)
  INPUT: X of type IncidentRun (ravenbank.yaml as applied in step (a), plus the step (b) commands)
  OUTPUT: boolean

  RETURN NOT parsesAsValidPython(X.embeddedScript)
         OR NOT servesHttp200OnGet(X.embeddedScript, port = 8080)
         OR NOT appliedInSinglePatch(X.stepB, "change-cause", "ALLOC_MB=300")
END FUNCTION
```

### Examples

- Committed `ravenbank.yaml` (HEAD): the container logs a Python `SyntaxError` and exits 1, the pod is in CrashLoopBackOff, and step (a) times out at 180s. Expected: Ready.
- Candidate fix, `ALLOC_MB=50`: the script prints `payments-worker starting, holding 50 MB`, allocates about 50 MiB, and serves `ok` with 200. The pod becomes Ready.
- Step (b) with the current two commands: step (f) prints revision 1 and revision 2 both with "release v2.4.0". Expected: revision 1 "release v2.3.0", revision 2 "release v2.4.0".
- Step (b) with the single patch: `ALLOC_MB=300` under 128Mi. The allocation `b"x" * (300 * 1024 * 1024)` exceeds the limit, the container is OOMKilled before it binds port 8080, and step (c) sees `OOMKilled`. This is the intended incident, not a defect.
- Edge case: a first run on a node without `python:3.12-alpine` cached includes image pull time inside the 180s timeout. The run records whether the image was cached.

## Expected Behavior

### Preservation Requirements

**Unchanged Behaviors:**
- `payments-worker` memory limit stays `128Mi` (3.1).
- Step (b) sets `ALLOC_MB=300` and the container is OOMKilled, so step (c) observes it (3.2).
- `payments-worker` keeps `ALLOC_MB=50`, the Deployment annotation "release v2.3.0", the Service on port 8080, and `checkout-api` polling `http://payments-worker:8080` (3.3).
- The context check, `cryptcoffee.yaml` and `namespaces.yaml` deployment, and the unaffected `tenant-cryptcoffee` stay as is (3.4).
- Data stays synthetic, with no credentials, tokens or account IDs, and no cluster mutation by the collector (3.5).
- Steps (d) and (e) keep the 30-second wait and the deletion of OOMKilled `payments-worker` pods (3.6).

**Scope:**
All inputs that do NOT involve the `payments-worker` embedded script or the step (b) commands are unaffected by this fix. This includes:
- `checkout-api` and its polling script
- The `payments-worker` Service, probe, ports, image and resource limits
- `cryptcoffee.yaml`, `namespaces.yaml`, `reset.sh`, and the shell logic of `incident.sh` outside step (b)

The expected correct behavior is defined in Property 1 below.

## Hypothesized Root Cause

### Defect 1: baseline never ready (confirmed)

1. **Corrupted embedded script**: Diagnostics showed CrashLoopBackOff, exit code 1, and a `SyntaxError` from the garbled `print` line. The missing `class H` handler and listener mean port 8080 would not serve even if the syntax error were repaired in isolation. The candidate fix restores all three pieces.

Residual risks, checked by the single verification run and not by extra cycles:
- **Memory headroom at baseline**: `ALLOC_MB=50` plus CPython overhead on alpine must stay below 128Mi (about 50 MiB plus about 15-25 MiB). Zero restarts of the baseline pod before step (b) shows this holds.
- **Cold image pull**: a pull can consume part of the 180s timeout. The run records whether the image was cached.

### Defect 2: both revisions show "release v2.4.0" (derived from the manifest, the script and Deployment controller behavior)

How the pieces connect:
- **Step (a) sets "release v2.3.0".** `ravenbank.yaml` puts `kubernetes.io/change-cause: "release v2.3.0"` in the Deployment's `metadata.annotations`, not in the pod template. When the Deployment controller creates the first ReplicaSet (revision 1), it copies the Deployment's annotations to the ReplicaSet, skipping its own bookkeeping annotations and `kubectl.kubernetes.io/last-applied-configuration`. Revision 1's ReplicaSet therefore carries "release v2.3.0".
- **History reads ReplicaSet annotations.** `kubectl rollout history` lists each revision from its ReplicaSet and prints that ReplicaSet's `kubernetes.io/change-cause`. It does not read the Deployment's current annotation.
- **The controller keeps syncing annotations onto the current ReplicaSet.** On every sync, the controller copies the Deployment's annotations onto the ReplicaSet that matches the current pod template. It stops touching a ReplicaSet once that ReplicaSet no longer matches the template.

Why the current step (b) fails:
1. `kubectl annotate deploy/payments-worker kubernetes.io/change-cause="release v2.4.0" --overwrite` changes only Deployment metadata. The pod template is unchanged, so the only matching ReplicaSet is still revision 1. The controller syncs the Deployment annotations onto it and overwrites its change-cause with "release v2.4.0". This is the "annotation lands on the old ReplicaSet" case.
2. `kubectl set env deploy/payments-worker ALLOC_MB=300` then changes the template. The controller creates the new ReplicaSet (revision 2) and copies the Deployment annotation, which is again "release v2.4.0".
3. Both ReplicaSets carry "release v2.4.0".

Because the two writes are separate, the controller observes a state in between them. A single write removes that state.

Placement matters. The annotation must go on the Deployment's `metadata.annotations`. Putting it in `spec.template.metadata.annotations` would not work: template annotations are copied onto pods, not onto ReplicaSet metadata, so `rollout history` would not show them. It would also make the pod template differ in a second way and break the symmetry with step (a), which uses the Deployment annotation.

Other considerations:
- `kubectl set env` does not touch the annotation, and `kubectl apply` of `ravenbank.yaml` is not repeated in step (b), so nothing else rewrites the annotation.
- The `--record` flag is deprecated and removed, so it is not a candidate mechanism.
- Strategic merge patch merges `containers` by `name` and `env` by `name`, so the patch must name the container `worker` and the variable `ALLOC_MB`, or it could add a duplicate or replace the list.

## Correctness Properties

Property 1: Bug Condition - baseline is ready, the incident fires, and history is correct

_For any_ run where the bug condition holds for the original files, the fixed files SHALL, in one full `reset.sh` then `incident.sh` run, start `payments-worker` without a Python error, answer GET `/` on port 8080 with 200, complete `rollout status deploy/payments-worker` within 180s without retries or a longer timeout, apply the change-cause annotation and `ALLOC_MB=300` in a single `kubectl patch`, report `OOMKilled observed.` in step (c), show ERROR lines in the checkout-api logs, show "release v2.3.0" for revision 1 and "release v2.4.0" for revision 2 in step (f), and exit with status 0.

**Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7**

Property 2: Preservation - everything outside the embedded script and step (b) is unchanged

_For any_ input where the bug condition does NOT hold (all parts of the manifests and scripts other than the `payments-worker` embedded script and the step (b) commands), the fixed files SHALL produce the same result as the original files, preserving the 128Mi limit, the `ALLOC_MB=50` baseline, the "release v2.3.0" annotation, the Service, `checkout-api`, `tenant-cryptcoffee` behavior, the step (b) `ALLOC_MB=300` OOMKilled outcome, steps (d) and (e), and synthetic-only data.

**Validates: Requirements 3.1, 3.2, 3.3, 3.4, 3.5, 3.6**

## Fix Implementation

### Changes Required

Assuming the root cause analysis is correct, there are two changes.

**Change 1 - File**: `demo/grimstone/ravenbank.yaml`

**Container**: `payments-worker` / `worker`, `command` block

This is the candidate already in the working tree. It is validated, not re-made.
1. **Restore the start-up print**: `print(f"payments-worker starting, holding {mb} MB", flush=True)` once, as one valid line.
2. **Restore the handler**: `class H(http.server.BaseHTTPRequestHandler)` with `do_GET` sending 200, ending headers and writing `b"ok"`, and a no-op `log_message`.
3. **Restore the listener**: `http.server.HTTPServer(("", 8080), H).serve_forever()`.
4. **Leave unchanged**: `image`, `env ALLOC_MB=50`, `ports`, `readinessProbe`, `resources.limits.memory: 128Mi`, the Deployment annotation "release v2.3.0", the Service, and `checkout-api`.

**Change 2 - File**: `demo/grimstone/incident.sh`

**Step**: (b)

1. **Replace the two commands** (`k ... annotate ...` and `k ... set env ...`) with one patch. Planned form:
   ```
   k -n "$RB" patch deploy/payments-worker --type=strategic -p \
     '{"metadata":{"annotations":{"kubernetes.io/change-cause":"release v2.4.0"}},"spec":{"template":{"spec":{"containers":[{"name":"worker","env":[{"name":"ALLOC_MB","value":"300"}]}]}}}}'
   ```
2. **Annotation location**: Deployment `metadata.annotations`, matching how step (a) sets "release v2.3.0". Not the pod template.
3. **Atomicity**: the patch is one API write. The controller sees the new annotation and the new template together, creates revision 2 with "release v2.4.0", and never re-syncs the annotation onto revision 1, which no longer matches the template. Revision 1 keeps "release v2.3.0".
4. **Values**: `ALLOC_MB` stays `"300"` (string, as env values must be). The 128Mi limit is not touched.
5. **Leave unchanged**: the `echo` text of step (b), the context check, steps (a), (c), (d), (e) and (f), and the rest of the script.

Contingent changes, made only if verification fails and only after re-hypothesizing: adjust probe timing or memory headroom for the baseline, never the step (b) values (`128Mi`, `ALLOC_MB=300`).

## Testing Strategy

### Validation Approach

Validation goes from cheapest to most expensive: static checks, then one full cluster run. Cluster steps run only in the later implementation or verification phase, and only against context `kind-spectral-evidence`. There are no repeated cycles.

### Exploratory Bug Condition Checking

**Goal**: Show the bug cheaply on the committed files without re-diagnosing the root cause on a cluster.

**Test Plan**: Run static checks only. Extract the `worker` script from `git show HEAD:demo/grimstone/ravenbank.yaml` and from the working tree, and compile each with Python 3.12. Read `incident.sh` step (b) to confirm it has two separate commands.

**Test Cases**:
1. **HEAD syntax check**: `ast.parse` on the HEAD script (will fail on unfixed code with `SyntaxError`).
2. **Candidate syntax check**: `ast.parse` on the working-tree script (should pass).
3. **Step (b) shape check**: `incident.sh` at HEAD contains separate `annotate` and `set env` commands (will fail the single-patch check on unfixed code).

**Expected Counterexamples**:
- A `SyntaxError` on the HEAD script.
- Step (b) at HEAD with two commands, which the controller behavior above turns into "release v2.4.0" on both revisions.

If the full run later shows a different failure, the root cause is re-opened and the failing pod's `kubectl describe` and logs are used to re-hypothesize.

### Fix Checking

**Goal**: Verify that for the buggy inputs, the fixed files produce the expected behavior in one run.

**Pseudocode:**
```
reset.sh
ASSERT no tenant-ravenbank AND no tenant-cryptcoffee namespace exists
result := incident.sh   // working-tree ravenbank.yaml and patched step (b)
ASSERT exit_status(result) = 0
       AND payments_worker_ready(result) WITHIN 180s
       AND step_b_executed(result)
       AND step_c_output(result) CONTAINS "OOMKilled observed."
       AND checkout_api_logs(result) CONTAINS "ERROR"
       AND rollout_history(result, revision = 1).changeCause = "release v2.3.0"
       AND rollout_history(result, revision = 2).changeCause = "release v2.4.0"
```

**Pass criteria (single run, no retries, no manual cleanup, no timeout changes):**
- **Exit status**: `incident.sh` exits 0. Capture the output to a file (for example with `tee`) and record `${PIPESTATUS[0]}`.
- **Step (c)**: the captured output contains `OOMKilled observed.`
- **checkout-api errors**: after the run, read-only `kubectl --context kind-spectral-evidence -n tenant-ravenbank logs deploy/checkout-api` shows at least one `ERROR upstream payments-worker` line. This check needs no change to `incident.sh`.
- **Step (f) history**: the captured `rollout history` output lists revision 1 with "release v2.3.0" and revision 2 with "release v2.4.0", and neither string appears on the other revision.
- **ReplicaSet cross-check**: read-only `kubectl get rs -n tenant-ravenbank -l app=payments-worker -o jsonpath` of each ReplicaSet's `kubernetes.io/change-cause` and `deployment.kubernetes.io/revision` agrees with the history.
- **Baseline before step (b)**: the captured step (a) output shows the rollout completing within 180s. The baseline pod log contains `payments-worker starting, holding 50 MB` and no traceback, and its restart count is 0.
- **Record, do not gate on**: whether `python:3.12-alpine` was cached, and the step (a) duration.

On failure, save the captured output, `kubectl describe pod` and `kubectl logs --previous` for the failing step, then stop and re-hypothesize.

### Preservation Checking

**Goal**: Verify that everything outside the embedded script and step (b) is unchanged and that step (b) still produces the OOM incident.

**Pseudocode:**
```
FOR ALL element IN (manifest fields and script steps outside payments-worker embeddedScript and step (b)) DO
  ASSERT HEAD(element) = workingTree(element)
END FOR
```

**Testing Approach**: Property-based testing is not a good fit here. The inputs are a fixed manifest and shell script, not a generated domain, and the repo's required property tests cover redaction, citation validation and the classifier. Preservation is checked with a structural diff plus the single full run, which exercises steps (b) to (f).

**Test Plan**: Diff HEAD against the working tree. Assert only the `payments-worker` script block in `ravenbank.yaml` and step (b) in `incident.sh` changed. Then use the single run for the step (b) outcome.

**Test Cases**:
1. **Diff scope**: `git diff --stat` lists only `demo/grimstone/ravenbank.yaml` and `demo/grimstone/incident.sh`. `reset.sh`, `cryptcoffee.yaml` and `namespaces.yaml` show no changes. The `incident.sh` hunk is limited to step (b).
2. **Field values**: parsed YAML still shows `memory: 128Mi`, `ALLOC_MB` `"50"`, Deployment annotation `release v2.3.0`, Service port 8080, `checkout-api` polling `http://payments-worker:8080`, and the same image and probe.
3. **Step (b) values**: `incident.sh` contains `ALLOC_MB` value `300` in the patch and no edit to the 128Mi limit. After step (b) the cluster shows the new pod `OOMKilled` (step (c) passes).
4. **Steps (d) and (e)**: the 30-second wait and the OOMKilled pod deletion are still present and run.
5. **Tenant isolation**: `tenant-cryptcoffee` `storefront` rollout completes in step (a) and its pods stay Running after step (e).
6. **Synthetic-only data**: no secrets, tokens or account IDs appear in the changed lines.

### Unit Tests

- **YAML structure**: parse `ravenbank.yaml` (all documents) and assert the `worker` container fields listed in Preservation test case 2.
- **Script validity**: extract the `command` script and `ast.parse` it with Python 3.12.
- **Script behavior locally**: run the extracted script with `ALLOC_MB=50`, assert the start-up line is printed, `GET /` returns 200 with body `ok`, and `log_message` produces no output.
- **Patch payload**: parse the JSON in the step (b) patch and assert it sets `metadata.annotations["kubernetes.io/change-cause"]` to `release v2.4.0` and container `worker` env `ALLOC_MB` to `"300"`, and that `incident.sh` has no separate `annotate` or `set env` call for those values.

### Property-Based Tests

- Not applicable to the demo manifest and shell script, for the reason given under Preservation Checking. The single full run verifies the end-to-end behavior, with the pass criteria defined in Fix Checking.

### Integration Tests

- **Full run**: one `./demo/grimstone/reset.sh` then one `./demo/grimstone/incident.sh` against `kind-spectral-evidence`, completing steps (a) through (f) and exiting 0.
- **Evidence checks**: after the run, the step (c) message, the checkout-api ERROR lines and the step (f) history are checked against the pass criteria in Fix Checking.
- **Failure capture**: on failure, save `kubectl describe pod`, `kubectl logs --previous` and the captured output, then stop and re-hypothesize.
- **Collector readiness**: after the run, confirm the OOMKilled evidence and the revision history are visible with read-only commands, so the collector can still capture them from `tenant-ravenbank`.
