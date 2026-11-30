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
- Run on AWS Lambda.
- Call Amazon Bedrock through the Converse API.
- Get credentials only from the Lambda IAM role.
- Never put API keys in code or config.

## UI
- Use React, Vite and TypeScript.
- Draw the board with SVG.
- Animate with Motion.

## Infrastructure
- Host the UI on Amplify Hosting.
- Expose the API through an API Gateway HTTP API with throttling.
- Deploy Lambda with AWS SAM.
- Add an AWS Budget alarm.
