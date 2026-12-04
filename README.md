<p align="center">
  <img src="docs/assets/logo.svg" alt="Spectral Evidence logo" width="96">
</p>

<h1 align="center">Spectral Evidence</h1>

<p align="center"><b>No spectral evidence. Only what the pod left behind.</b></p>

A Kubernetes pod dies. By the time someone looks, its logs are gone, its events are expiring, and the postmortem turns into guesswork. Spectral Evidence captures what the dead pod left behind, lets deterministic rules decide what can be known, and then holds a séance. An LLM answers questions about the death, but every word it quotes must exist verbatim in the evidence, and the rules cap how certain it may be.

Then you **burn evidence** and watch the certainty fall.

- **Live demo:** https://kirthikvenkatram.github.io/spectral-evidence/
- **Video:** https://youtu.be/bGnncSzQ_YE
- **Built for:** Kiroween 2026 · Costume Contest

---

## What it does

1. **Collect.** One read-only command snapshots a dead or crashing pod: its status, events, ReplicaSet rollout history, the pod spec, node conditions, neighbouring pods and whatever logs remain. Secrets are redacted at capture. The output is a single JSON bundle with a manifest of content hashes.
2. **Classify.** A deterministic rules engine reads the bundle and gives a verdict (`OOM`, `PROBE`, `IMAGE`, `ROLLOUT`, `DELETED` or `UNKNOWN`, with node memory pressure checked as a separate finding) and a certainty level: `confirmed`, `probable` or `hypothesis`. Every rule claim cites evidence IDs with verbatim quotes.
3. **Interrogate.** An LLM answers a question about the bundle. Its answer is validated: every cited ID must exist, every quote must appear verbatim in the cited evidence, and no claim may be more certain than the weakest rule finding it relies on. If validation fails twice, the answer is "THE SPIRITS ARE SILENT".
4. **Burn.** In the Morgue UI, burn any piece of evidence. The rules re-run without it, the verdict and certainty update, and the answer switches to the one computed without that evidence. Burn the OOMKilled status on the Grimstone case, and the verdict moves from `OOM · confirmed` to `ROLLOUT · probable`.

## The Morgue (web UI)

- A morgue of case drawers with toe tags, one per captured bundle.
- An Ouija board that spells the verdict, with threads from each claim to the exact evidence it quotes.
- Evidence as case-file paper. Burning a card chars it to ash, and the timeline, verdict, answer and "What changed" panel all update.
- **Open your own bundle:** drop a bundle collected from your own cluster. It is read in your browser only, with no upload, no server and no API key, and analysed in rules-only mode.
- Respects `prefers-reduced-motion`, with 44px targets and keyboard operation throughout.

The hosted demo ships pre-computed AI answers for five synthetic cases captured from a local kind demo cluster, so it costs nothing to run and cannot be abused. To ask the AI live, run the investigator locally with your own key (below).

## Run it on your own cluster

Needs Node 22 and pnpm (`corepack enable`).

```bash
git clone https://github.com/KirthikVenkatram/spectral-evidence && cd spectral-evidence
pnpm install && pnpm -r build

# 1. Collect (read-only, uses your current kubeconfig)
node packages/collector/dist/bin.js collect \
  --context <ctx> --namespace <ns> --pod <pod> --out bundle.json
# A pod that no longer exists: add --deployment <name>

# 2. Ask the AI (optional). Copy .env.example to .env and set LLM_API_KEY.
node --env-file=.env packages/investigator/dist/cli/bin.js investigate \
  --bundle bundle.json --question "Why did this pod die?"

# 3. Open the Morgue and drop bundle.json into "Open your own bundle"
pnpm --filter @spectral/morgue dev
```

The investigator talks to any OpenAI-compatible endpoint (`LLM_BASE_URL`, `LLM_MODEL`, `LLM_API_KEY`). The demo answers were generated with `openai/gpt-oss-120b` on Groq's free tier.

### Least-privilege RBAC

The collector only needs `get` and `list` on pods, `pods/log`, events, nodes, ReplicaSets and Deployments. See [`demo/rbac/collector-readonly.yaml`](demo/rbac/collector-readonly.yaml). It never writes to the cluster and never reads Secrets.

## Reproduce the demo

```bash
kind create cluster --name spectral-evidence
demo/grimstone/reset.sh && demo/grimstone/incident.sh   # release v2.4.0 OOM-loops payments-worker
```

`demo/haunted.yaml` adds three smaller ghosts (OOM, failing liveness probe, bad image).

## Repository layout

| Path | What |
|---|---|
| `packages/schema` | Zod schemas for bundles, claims and answers; manifest verification; shared fast-check arbitraries (`@spectral/schema/testing`) |
| `packages/collector` | The read-only capture CLI and redaction |
| `packages/classifier` | Deterministic, browser-safe rules engine |
| `packages/investigator` | LLM client, prompt budget, quote validation, level caps, `investigate` and `precompute` CLIs |
| `apps/morgue` | React + Vite static site (GitHub Pages) |
| `demo/` | The Grimstone and haunted demo workloads, RBAC |
| `fixtures/captured/` | Bundles captured from the demo cluster (synthetic data) |
| `.kiro/` | Specs, steering and hooks used to build all of the above |

## Built with Kiro

Every package started as a Kiro spec (requirements → design → tasks) before any code was written. Nine specs live in `.kiro/specs`. Five steering files hold the product, tech, structure, evidence and security rules. A hook runs the test suites whenever package source is saved. Property-based tests (fast-check) cover the schema, redaction, the classifier and the UI, including the core promise that **burning evidence never raises a claim's certainty**. About 1,660 tests in total. The full story is in [`docs/kiro-journal.md`](docs/kiro-journal.md).

## Security

- Read-only RBAC; no cluster writes.
- Secrets are redacted at capture, and the count is shown on every case.
- Bundles opened in the browser never leave it: no upload, no storage.
- No API keys in the repo or the hosted site. A steering rule forbids agents from reading `.env`, and tests build secret-shaped values at runtime instead of committing them.

## License

MIT, see [LICENSE](LICENSE).
