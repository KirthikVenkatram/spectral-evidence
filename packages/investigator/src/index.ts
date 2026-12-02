// Public API barrel.
export { investigate, type InvestigateOptions } from "./investigate.js";
export { loadLlmConfig, type LlmConfig } from "./config.js";
export { createProviderClient, ProviderError, type ChatMessage, type ProviderClientOptions } from "./providerClient.js";
export { buildPrompt, type PromptInput } from "./prompt.js";
export { redactEvidence } from "./redact.js";
export { parseModelOutput, type ParseOutcome } from "./parser.js";
export { validateAttempt, type ValidationInput, type ValidationOutcome } from "./validate.js";
export { computeLevelCap, applyLevelCap } from "./levelCap.js";
export { Provenance, InvestigationResult, PrecomputedAnswer, AnswerIndexEntry, AnswerIndex } from "./provenance.js";
export { QuestionsManifestEntry, QuestionsManifest } from "./cli/manifest.js";
export { main } from "./cli/main.js";
