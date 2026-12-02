---
inclusion: always
---

# Tech

## Language and tooling
- Use TypeScript everywhere, in strict mode.
- Use pnpm workspaces. Never use npm.
- Define all schemas with Zod.
- Test with Vitest and fast-check.
- Write property-based tests for redaction, citation validation and the classifier.

## Collector
- Use @kubernetes/client-node.
- Use read-only RBAC.

## Investigator
- Use one OpenAI-compatible chat provider, configured by env vars `LLM_BASE_URL`, `LLM_MODEL` and `LLM_API_KEY`.
- Read them from a gitignored `.env`. `.env.example` lists the names only.
- Default is Groq's free tier: `https://api.groq.com/openai/v1`, model `openai/gpt-oss-120b`, fallback `qwen/qwen3.8-27b`.
- Local Ollama works by changing these vars only.
- Parse only `message.content` from responses. Ignore any reasoning field.
- Request structured JSON output. The claim validator is the source of truth.
- Only the CLI reads API keys. Never bundle a key into the web app.

## UI
- Use React, Vite and TypeScript.
- Draw the board with SVG.
- Animate with Motion.

## Infrastructure
- The hosted app is fully static and replays pre-computed, validated answers.
- No backend, Lambda, API Gateway, Amplify or SAM.
- Host on GitHub Pages via GitHub Actions.
- Project cost target is $0. Use no paid services anywhere.
