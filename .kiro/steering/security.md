---
inclusion: always
---

# Security

- Redact secrets before writing any bundle to disk and before any LLM call.
- Never log raw environment values or Secret data.
- Never let the collector mutate cluster state.
- Use synthetic data only in fixtures and demos. Never use real cluster data.
- Keep credentials, tokens and account IDs out of the repo.
- Use `.env.example` for variable names only.
- The agent (Kiro) must never open, read, print, search or scan `.env` or any file matching `.env.*`. Only `.env.example` may be read. This rule binds the agent, not application code: the investigator may load `LLM_*` variables from `.env` at runtime as its spec defines, and must never read any other env file.
- Test secrets must come from the fake-secrets helpers (`packages/investigator/src/testing/fake-secrets.ts`). Never write a secret-shaped literal (AWS key, token, JWT, key block, `password=` value) in any file, including tests, fixtures, docs and specs. Build such values at runtime.
