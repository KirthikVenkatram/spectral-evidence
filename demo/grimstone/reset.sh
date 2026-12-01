#!/usr/bin/env bash
set -euo pipefail

CTX="kind-spectral-evidence"
echo "Laying the tenants to rest..."
kubectl --context "$CTX" delete namespace tenant-ravenbank tenant-cryptcoffee --ignore-not-found
