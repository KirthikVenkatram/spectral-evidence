#!/usr/bin/env bash
set -euo pipefail

CTX="kind-spectral-evidence"
DIR="$(cd "$(dirname "${BASH_SOURCE[0]}")" && pwd)"
RB="tenant-ravenbank"
k() { kubectl --context "$CTX" "$@"; }

# Names of payments-worker pods whose container was OOMKilled at least once.
oom_pods() {
  local tmpl='{{range .items}}{{$n := .metadata.name}}{{range .status.containerStatuses}}{{if .lastState.terminated}}{{if eq .lastState.terminated.reason "OOMKilled"}}{{$n}}{{"\n"}}{{end}}{{end}}{{if .state.terminated}}{{if eq .state.terminated.reason "OOMKilled"}}{{$n}}{{"\n"}}{{end}}{{end}}{{end}}{{end}}'
  k -n "$RB" get pods -l app=payments-worker -o go-template="$tmpl" | sort -u
}

if ! kubectl config get-contexts -o name | grep -qx "$CTX"; then
  echo "Context $CTX not found. Create the kind cluster first." >&2
  exit 1
fi

echo "== Grimstone Cloud: a quiet evening in the tenant wards =="

echo "[a] Raising the tenants and their apps..."
k apply -f "$DIR/namespaces.yaml"
k apply -f "$DIR/ravenbank.yaml" -f "$DIR/cryptcoffee.yaml"
k -n "$RB" rollout status deploy/payments-worker --timeout=180s
k -n "$RB" rollout status deploy/checkout-api --timeout=180s
k -n tenant-cryptcoffee rollout status deploy/storefront --timeout=180s

echo "[b] Release v2.4.0 ships. It allocates 300 MB under a 128Mi limit..."
k -n "$RB" patch deploy/payments-worker --type=strategic -p \
  '{"metadata":{"annotations":{"kubernetes.io/change-cause":"release v2.4.0"}},"spec":{"template":{"spec":{"containers":[{"name":"worker","env":[{"name":"ALLOC_MB","value":"300"}]}]}}}}'

echo "[c] Waiting for the new payments-worker pod to be OOMKilled..."
for i in $(seq 1 90); do
  if [ -n "$(oom_pods)" ]; then
    echo "    OOMKilled observed."
    break
  fi
  if [ "$i" -eq 90 ]; then
    echo "Timed out waiting for OOMKilled." >&2
    exit 1
  fi
  sleep 2
done

echo "[d] checkout-api keeps calling the dying worker. Waiting 30 seconds for errors..."
sleep 30

echo "[e] The crash-looping pod is deleted. Its evidence vanishes..."
for p in $(oom_pods); do
  k -n "$RB" delete pod "$p" --wait=false
done

echo "[f] What is left behind:"
k -n "$RB" rollout history deploy/payments-worker
k get pods -n "$RB"
k get pods -n tenant-cryptcoffee
echo "Now run the collector against $RB. tenant-cryptcoffee is unaffected."
