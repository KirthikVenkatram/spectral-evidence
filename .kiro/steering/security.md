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
- Never open, read, print, search or scan `.env` or any file matching `.env.*`. Only `.env.example` may be read.
