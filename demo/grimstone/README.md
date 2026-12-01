# Grimstone Cloud demo

1. Grimstone Cloud (fictional) runs apps for two tenants on the kind cluster: `tenant-ravenbank` and `tenant-cryptcoffee`.
2. Ravenbank's `checkout-api` calls `payments-worker` every 2 seconds. Release v2.3.0 allocates 50 MB and runs fine.
3. Release v2.4.0 allocates 300 MB under a 128Mi limit. The new pod is OOMKilled and `checkout-api` starts logging errors.
4. `incident.sh` then deletes the crash-looping pod, so its previous logs and events vanish. Run the collector against `tenant-ravenbank` afterwards.
5. Cryptcoffee's `storefront` stays healthy. `reset.sh` removes both tenants. All data is synthetic.

Run `./incident.sh` with kube context `kind-spectral-evidence`.
