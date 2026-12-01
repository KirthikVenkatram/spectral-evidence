# Bugfix Requirements Document

## Introduction

The Grimstone demo script `demo/grimstone/incident.sh` has two defects.

1. It fails at step (a). The baseline `payments-worker` (release v2.3.0, `ALLOC_MB=50`, 128Mi memory limit) in namespace `tenant-ravenbank` never becomes ready, so `kubectl rollout status deploy/payments-worker --timeout=180s` times out and `set -e` aborts the script. Step (b), the bad release that should be OOMKilled, never runs, and the demo cannot produce the incident the collector is meant to capture.
2. Step (f) `rollout history` shows "release v2.4.0" as the change-cause for both revisions. Rollout history is evidence the investigator cites, so a wrong change-cause on revision 1 would produce a false citation. Revision 1 must show "release v2.3.0" and revision 2 must show "release v2.4.0".

Root cause of defect 1 (confirmed by diagnostics): the `payments-worker` pod ends in CrashLoopBackOff with exit code 1. The container log shows a `SyntaxError` raised by a garbled `print` line in the embedded Python of `demo/grimstone/ravenbank.yaml` (line 28). The `print(f"payments-worker starting, ...")` statement was repeated mid-line and the `class H` HTTP handler was missing. Port 8080 never served, and the readiness probe (`httpGet /` on port 8080) never passed.

The working tree contains an uncommitted edit to `ravenbank.yaml` (lines 28-36) that defines a handler answering GET with 200 and body "ok". This document treats that edit as a candidate fix to be validated in later phases, not as completed work.

Defect 2 arises in step (b), which sets the change-cause annotation and `ALLOC_MB=300` in separate commands. The annotation and the environment change must be applied together in a single `kubectl patch`, so the new ReplicaSet receives "release v2.4.0" and the old ReplicaSet keeps "release v2.3.0".

Verification is one full run of `reset.sh` then `incident.sh`, because each run takes minutes.

Constraints from workspace rules: demo data stays synthetic, no credentials or account IDs are added, and the collector never mutates cluster state.

## Bug Analysis

### Current Behavior (Defect)

1.1 WHEN `incident.sh` applies `ravenbank.yaml` in step (a) with the corrupted embedded Python (repeated `print` statement, missing `class H` handler) THEN the system raises a `SyntaxError` in the `payments-worker` container at startup, and the container exits with code 1 and enters CrashLoopBackOff.

1.2 WHEN the `payments-worker` container has failed at startup THEN the system never serves HTTP on port 8080, so the readiness probe never passes and the pod never becomes ready.

1.3 WHEN step (a) runs `rollout status deploy/payments-worker --timeout=180s` against a pod that never becomes ready THEN the system times out and exits non-zero, and `set -e` aborts `incident.sh`.

1.4 WHEN `incident.sh` aborts in step (a) THEN the system never runs step (b) (`ALLOC_MB=300`), so no OOMKilled incident is produced and steps (c) to (f) never execute.

1.5 WHEN step (b) sets the change-cause annotation and `ALLOC_MB=300` in separate commands and step (f) prints `rollout history` THEN the system shows "release v2.4.0" as the change-cause for both revision 1 and revision 2.

### Expected Behavior (Correct)

2.1 WHEN `incident.sh` applies `ravenbank.yaml` in step (a) THEN the system SHALL start the `payments-worker` container without a Python syntax or startup error, with the `ALLOC_MB=50` allocation completing under the 128Mi limit.

2.2 WHEN the `payments-worker` container has started THEN the system SHALL answer HTTP GET `/` on port 8080 with status 200, so the readiness probe passes and the pod becomes ready.

2.3 WHEN step (a) runs `rollout status deploy/payments-worker --timeout=180s` THEN the system SHALL report the rollout as complete within the timeout, without depending on retries or a longer timeout.

2.4 WHEN step (a) completes THEN the system SHALL proceed to step (b).

2.5 WHEN step (b) ships release v2.4.0 THEN the system SHALL apply the change-cause annotation "release v2.4.0" and `ALLOC_MB=300` in a single `kubectl patch`, so the new ReplicaSet receives "release v2.4.0" and the old ReplicaSet keeps "release v2.3.0".

2.6 WHEN step (f) prints `rollout history deploy/payments-worker` THEN the system SHALL show change-cause "release v2.3.0" for revision 1 and "release v2.4.0" for revision 2.

2.7 WHEN one full `./demo/grimstone/reset.sh` followed by one full `./demo/grimstone/incident.sh` runs against context `kind-spectral-evidence` THEN the system SHALL meet all of the following in that single run:
- `incident.sh` exits with status 0.
- Step (c) reports `OOMKilled observed.`
- The checkout-api logs show ERROR lines.
- Step (f) shows the correct rollout history from 2.6.

### Unchanged Behavior (Regression Prevention)

3.1 WHEN `ravenbank.yaml` is applied THEN the system SHALL CONTINUE TO set the `payments-worker` memory limit to 128Mi.

3.2 WHEN step (b) sets `ALLOC_MB=300` on `payments-worker` under the 128Mi limit THEN the system SHALL CONTINUE TO cause the container to be OOMKilled, so step (c) observes an OOMKilled pod.

3.3 WHEN `ravenbank.yaml` is applied THEN the system SHALL CONTINUE TO deploy `payments-worker` with `ALLOC_MB=50`, the change-cause annotation "release v2.3.0", the `payments-worker` Service on port 8080, and the `checkout-api` Deployment that polls `http://payments-worker:8080`.

3.4 WHEN `incident.sh` runs steps (a) through (c) THEN the system SHALL CONTINUE TO check that the `kind-spectral-evidence` context exists, and SHALL CONTINUE TO deploy `cryptcoffee.yaml` and `namespaces.yaml` so that `tenant-cryptcoffee` is unaffected by the incident.

3.5 WHEN `reset.sh` or `incident.sh` runs THEN the system SHALL CONTINUE TO use only synthetic data, add no credentials, tokens or account IDs, and leave the collector read-only with respect to cluster state.

3.6 WHEN `incident.sh` runs steps (d) and (e) THEN the system SHALL CONTINUE TO wait 30 seconds for checkout-api errors and delete the OOMKilled `payments-worker` pods.

## Bug Condition

```pascal
FUNCTION isBugCondition(X)
  INPUT: X of type IncidentRun (ravenbank.yaml as applied in step (a), plus the step (b) commands)
  OUTPUT: boolean

  // True when the worker cannot start and serve port 8080,
  // or when the change-cause and env change are not applied in one patch
  RETURN NOT parsesAsValidPython(X.embeddedScript)
         OR NOT servesHttp200OnGet(X.embeddedScript, port = 8080)
         OR NOT appliedInSinglePatch(X.stepB, "change-cause", "ALLOC_MB=300")
END FUNCTION
```

```pascal
// Property: Fix Checking (single full reset.sh then incident.sh run)
FOR ALL X WHERE isBugCondition(X) DO
  result ← incidentSh'(X)
  ASSERT payments_worker_ready(result) WITHIN 180s
         AND step_b_executed(result)
         AND step_c_output(result) CONTAINS "OOMKilled"
         AND checkout_api_logs(result) CONTAINS "ERROR"
         AND rollout_history(result, revision = 1).changeCause = "release v2.3.0"
         AND rollout_history(result, revision = 2).changeCause = "release v2.4.0"
         AND exit_status(result) = 0
END FOR
```

```pascal
// Property: Preservation Checking
FOR ALL X WHERE NOT isBugCondition(X) DO
  ASSERT F(X) = F'(X)
END FOR
```

Counterexamples:
- Applying the corrupted `ravenbank.yaml` and running step (a) leaves `payments-worker` not ready, and `rollout status` times out after 180s.
- Running step (b) with a separate annotate and set env, then step (f), shows "release v2.4.0" on both revisions.
