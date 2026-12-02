import { readFileSync } from "node:fs";

export interface LlmConfig {
  /** Normalized, no trailing slash. */
  baseUrl: string;
  model: string;
  /** "" when not required/not set. */
  apiKey: string;
}

export const DEFAULT_BASE_URL = "https://api.groq.com/openai/v1";
export const DEFAULT_MODEL = "openai/gpt-oss-120b";

const LLM_CONFIG_NAMES = ["LLM_BASE_URL", "LLM_MODEL", "LLM_API_KEY"] as const;
type LlmConfigName = (typeof LLM_CONFIG_NAMES)[number];

const LOCAL_HOSTS = new Set(["localhost", "127.0.0.1", "[::1]"]);

function isLlmConfigName(name: string): name is LlmConfigName {
  return (LLM_CONFIG_NAMES as readonly string[]).includes(name);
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

  return { baseUrl: baseUrlText.replace(/\/+$/, ""), model, apiKey };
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
