---
inclusion: always
---

# Structure

- `packages/schema`: Zod evidence-bundle and claim schemas (the shared contract).
- `packages/collector`: CLI that writes incident bundles.
- `packages/classifier`: deterministic rules producing cited findings.
- `packages/investigator`: Lambda handler, Bedrock call, claim validator.
- `apps/morgue`: the React UI.
- `fixtures/`: synthetic incident bundles only.
- `demo/`: kind cluster manifests and the demo incident script.
- `docs/kiro-journal.md`: development journal.

## Conventions
- Export every package's public API from `src/index.ts`.
- Keep tests next to the source they cover.
- Import shared types from `packages/schema`. Do not redefine them.
