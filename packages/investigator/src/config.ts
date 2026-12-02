import { readFileSync } from "node:fs";

export interface LlmConfig {
  /** Normalized, no trailing slash. */
  baseUrl: string;
  model: string;
  /** "" when not required/not set. */
  apiKey: string;
  /** Sent as `reasoning_effort` when set. Absent means the field is omitted. */
  reasoningEffort?: ReasoningEffort;
}

export const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_MODEL = "openai/gpt-oss-120b";

const LLM_CONFIG_NAMES = ["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY"] as const;
export const MAX_PROMPT_TOKENS_NAME = "LLM_MAX_PROMPT_TOKENS";
export const DEFAULT_MAX_PROMPT_TOKENS = 4500;
/** The only names ever kept from `.env`. */
export const MAX_COMPLETION_TOKENS_NAME = "LLM_MAX_COMPLETION_TOKENS";
/** Reasoning models spend completion tokens on hidden reasoning, so the default leaves room for it. */
export const DEFAULT_MAX_COMPLETION_TOKENS = 2500;
export const REASONING_EFFORT_NAME = "LLM_REASONING_EFFORT";
export const REASONING_EFFORTS = ["low", "medium", "high"] as const;
export type ReasoningEffort = (typeof REASONING_EFFORTS)[number];
const ENV_NAMES = [
  ...LLM_CONFIG_NAMES,
  MAX_PROMPT_TOKENS_NAME,
  MAX_COMPLETION_TOKENS_NAME,
  REASONING_EFFORT_NAME,
] as const;
type LlmConfigName = (typeof ENV_NAMES)[number];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLlmConfigName(name: string): name is LlmConfigName {
  return (ENV_NAMES as readonly string[]).includes(name);
}

/**
 * Minimal KEY=VALUE parser. Ignores blank lines and `#` comments, accepts an
 * optional `export ` prefix and one pair of matching surrounding quotes.
 * Only the three Llm_Config names are kept; every other name is discarded.
 */
function parseEnvText(text: string): Partial<Record<LlmConfigName, string>> {
  const out: Partial<Record<LlmConfigName, string>> = {};
  for (const rawLine of text.split(/\r?\n/)) {
    const line = rawLine.trim();
    if (line === "" || line.startsWith("#")) continue;
    const eq = line.indexOf("=");
    if (eq === -1) continue;
    const name = line.slice(0, eq).replace(/^export\s+/, "").trim();
    if (!isLlmConfigName(name)) continue;
    let value = line.slice(eq + 1).trim();
    if (value.length >= 2) {
      const first = value[0];
      if ((first === '"' || first === "'") && value.endsWith(first)) {
        value = value.slice(1, -1);
      }
    }
    out[name] = value;
  }
  return out;
}

export function loadLlmConfig(
  env: NodeJS.ProcessEnv,
  readEnvFile: () => string | undefined,
): LlmConfig {
  const fromFile = parseEnvText(readEnvFile() ?? "");
  const effective: Partial<Record<LlmConfigName, string>> = { ...fromFile };
  for (const name of LLM_CONFIG_NAMES) {
    const v = env[name];
    if (v !== undefined) effective[name] = v;
  }

  const rawBase = effective.LLM_BASE_URL?.trim() ?? "";
  const baseUrlText = rawBase === "" ? DEFAULT_BASE_URL : rawBase;
  const rawModel = effective.LLM_MODEL?.trim() ?? "";
  const model = rawModel === "" ? DEFAULT_MODEL : rawModel;
  const apiKey = effective.LLM_API_KEY?.trim() ?? "";

  let url: URL;
  try {
    url = new URL(baseUrlText);
  } catch {
    // The value is deliberately not echoed: it may carry credentials.
    throw new Error("LLM_BASE_URL is invalid: expected a valid http or https URL");
  }
  if (url.protocol !== "http:" && url.protocol !== "https:") {
    throw new Error("LLM_BASE_URL is invalid: expected a valid http or https URL");
  }

  if (apiKey === "" && !LOCAL_HOSTS.has(url.hostname)) {
    throw new Error("LLM_API_KEY is missing: it is required for non-local providers");
  }

  const rawEffort = (env[REASONING_EFFORT_NAME] ?? fromFile[REASONING_EFFORT_NAME] ?? "").trim();
  let reasoningEffort: ReasoningEffort | undefined;
  if (rawEffort !== "") {
    if (!(REASONING_EFFORTS as readonly string[]).includes(rawEffort)) {
      throw new Error(`${REASONING_EFFORT_NAME} is invalid: expected low, medium or high`);
    }
    reasoningEffort = rawEffort as ReasoningEffort;
  } else if (url.hostname === "groq.com" || url.hostname.endsWith(".groq.com")) {
    reasoningEffort = "low";
  }

  return {
    baseUrl: baseUrlText.replace(/\/+$/, ""),
    model,
    apiKey,
    ...(reasoningEffort !== undefined ? { reasoningEffort } : {}),
  };
}

/** Parses a prompt token budget. Returns undefined unless the text is a positive integer. */
export function parsePromptTokens(text: string): number | undefined {
  const t = text.trim();
  if (!/^\d+$/.test(t)) return undefined;
  const n = Number(t);
  return Number.isSafeInteger(n) && n > 0 ? n : undefined;
}

/**
 * Resolves the prompt token budget from `LLM_MAX_PROMPT_TOKENS` (process env wins over `.env`).
 * Unset or empty gives the default. Any other non-positive-integer value throws.
 */
export function loadMaxPromptTokens(
  env: NodeJS.ProcessEnv,
  readEnvFile: () => string | undefined,
): number {
  return loadPositiveInt(MAX_PROMPT_TOKENS_NAME, DEFAULT_MAX_PROMPT_TOKENS, env, readEnvFile);
}

/** Resolves the completion token limit (`max_tokens`) from `LLM_MAX_COMPLETION_TOKENS`. Default 2500. */
export function loadMaxCompletionTokens(
  env: NodeJS.ProcessEnv,
  readEnvFile: () => string | undefined,
): number {
  return loadPositiveInt(MAX_COMPLETION_TOKENS_NAME, DEFAULT_MAX_COMPLETION_TOKENS, env, readEnvFile);
}

function loadPositiveInt(
  name: typeof MAX_PROMPT_TOKENS_NAME | typeof MAX_COMPLETION_TOKENS_NAME,
  fallback: number,
  env: NodeJS.ProcessEnv,
  readEnvFile: () => string | undefined,
): number {
  const fromFile = parseEnvText(readEnvFile() ?? "")[name];
  const raw = (env[name] ?? fromFile ?? "").trim();
  if (raw === "") return fallback;
  const n = parsePromptTokens(raw);
  if (n === undefined) {
    throw new Error(`${name} is invalid: expected a positive integer`);
  }
  return n;
}

/**
 * Default `.env` reader for the CLI. Opens only `./.env`; absence (or any read
 * failure) yields `undefined`. Never opens any `.env.*` path.
 */
export function readDotEnv(): string | undefined {
  try {
    return readFileSync(".env", "utf8");
  } catch {
    return undefined;
  }
}
