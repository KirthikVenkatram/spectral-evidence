// Public API barrel.
export { investigate, type InvestigateOptions } from "./investigate.js";
export { loadLlmConfig, loadMaxPromptTokens, loadMaxCompletionTokens, DEFAULT_MAX_PROMPT_TOKENS, DEFAULT_MAX_COMPLETION_TOKENS, type LlmConfig } from "./config.js";
export { estimateTokens, fitPromptToBudget, type FittedPrompt } from "./promptBudget.js";
export { createProviderClient, ProviderError, RejectedOutputError, type ChatMessage, type ProviderClientOptions } from "./providerClient.js";
export { buildPrompt, type PromptInput } from "./prompt.js";
export { redactEvidence } from "./redact.js";
export { parseModelOutput, type ParseOutcome } from "./parser.js";
export { validateAttempt, type ValidationInput, type ValidationOutcome } from "./validate.js";
export { computeLevelCap, applyLevelCap } from "./levelCap.js";
export { Provenance, InvestigationResult, PrecomputedAnswer, AnswerIndexEntry, AnswerIndex } from "@spectral/schema";
export { QuestionsManifestEntry, QuestionsManifest } from "./cli/manifest.js";
export { main } from "./cli/main.js";
