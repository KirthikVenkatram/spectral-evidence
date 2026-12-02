import { DEFAULT_MAX_COMPLETION_TOKENS, type LlmConfig } from "./config.js";

export interface ChatMessage {
  role: "system" | "user";
  content: string;
}

export interface ProviderClientOptions {
  fetch: typeof fetch;
  sleep: (ms: number) => Promise<void>;
  config: LlmConfig;
  /** Sent as `max_tokens` on every request. Default 2500. */
  maxCompletionTokens?: number;
}

export const REQUEST_TIMEOUT_MS = 120_000;
export const MAX_RATE_LIMIT_RETRIES = 5;
export const BACKOFF_BASE_MS = 1_000;
export const BACKOFF_CAP_MS = 60_000;
export const MAX_BODY_CHARS = 200;

export class ProviderError extends Error {
  readonly status?: number;

  constructor(message: string, status?: number) {
    super(message);
    this.name = "ProviderError";
    if (status !== undefined) this.status = status;
  }
}

/**
 * The provider rejected the model's output itself (Groq HTTP 400 `json_validate_failed`: the
 * JSON was invalid or cut off). This is a failed Attempt, not a provider error.
 */
export class RejectedOutputError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "RejectedOutputError";
  }
}

function isJsonValidateFailed(text: string): boolean {
  try {
    const code = ((JSON.parse(text) as { error?: { code?: unknown } } | null)?.error ?? {}).code;
    return code === "json_validate_failed";
  } catch {
    return false;
  }
}

/**
 * Replaces every occurrence of the API key and every Authorization header
 * value (or bearer token) with `[REDACTED]`.
 */
export function redactSecrets(message: string, apiKey: string): string {
  let out = message;
  if (apiKey !== "") out = out.split(apiKey).join("[REDACTED]");
  out = out.replace(/(authorization["']?\s*[:=]\s*)(?:"[^"]*"|'[^']*'|[^\r\n,}]*)/gi, "$1[REDACTED]");
  out = out.replace(/\bBearer\s+[A-Za-z0-9._~+/=-]+/gi, "Bearer [REDACTED]");
  return out;
}

function capBody(body: string): string {
  return body.length > MAX_BODY_CHARS ? `${body.slice(0, MAX_BODY_CHARS)}…` : body;
}

/** Redacts, then caps the embedded body, so a key is never split across the cut. */
function safeBody(body: string, apiKey: string): string {
  return capBody(redactSecrets(body, apiKey));
}

function retryAfterMs(header: string | null): number | undefined {
  if (header === null) return undefined;
  const text = header.trim();
  if (!/^\d+(\.\d+)?$/.test(text)) return undefined;
  const seconds = Number(text);
  if (!Number.isFinite(seconds)) return undefined;
  return Math.min(seconds * 1000, BACKOFF_CAP_MS);
}

function backoffMs(retryIndex: number): number {
  return Math.min(BACKOFF_BASE_MS * 2 ** retryIndex, BACKOFF_CAP_MS);
}

export function createProviderClient(opts: ProviderClientOptions): {
  send(messages: ChatMessage[]): Promise<string>;
} {
  const { config } = opts;
  const url = `${config.baseUrl.replace(/\/$/, "")}/chat/completions`;

  const fail = (message: string, status?: number): ProviderError =>
    new ProviderError(redactSecrets(message, config.apiKey), status);

  async function requestOnce(messages: ChatMessage[]): Promise<{
    status: number;
    ok: boolean;
    retryAfter: string | null;
    text: string;
  }> {
    const headers: Record<string, string> = { "Content-Type": "application/json" };
    if (config.apiKey !== "") headers.Authorization = `Bearer ${config.apiKey}`;
    const controller = new AbortController();
    const timer = setTimeout(() => controller.abort(), REQUEST_TIMEOUT_MS);
    try {
      const res = await opts.fetch(url, {
        method: "POST",
        headers,
        body: JSON.stringify({
          model: config.model,
          temperature: 0,
          max_tokens: opts.maxCompletionTokens ?? DEFAULT_MAX_COMPLETION_TOKENS,
          ...(config.reasoningEffort !== undefined ? { reasoning_effort: config.reasoningEffort } : {}),
          response_format: { type: "json_object" },
          messages,
        }),
        signal: controller.signal,
      });
      const text = await res.text();
      return {
        status: res.status,
        ok: res.ok,
        retryAfter: res.headers.get("retry-after"),
        text,
      };
    } catch (err) {
      if (controller.signal.aborted) {
        throw fail(`Provider request timed out after ${REQUEST_TIMEOUT_MS / 1000}s`);
      }
      const detail = err instanceof Error ? err.message : String(err);
      throw fail(`Provider request failed: ${capBody(detail)}`);
    } finally {
      clearTimeout(timer);
    }
  }

  async function send(messages: ChatMessage[]): Promise<string> {
    for (let retries = 0; ; retries++) {
      const res = await requestOnce(messages);

      if (res.status === 429) {
        if (retries >= MAX_RATE_LIMIT_RETRIES) {
          throw fail(
            `Provider rate limit: still 429 after ${MAX_RATE_LIMIT_RETRIES} retries: ${safeBody(res.text, config.apiKey)}`,
            429,
          );
        }
        await opts.sleep(retryAfterMs(res.retryAfter) ?? backoffMs(retries));
        continue;
      }

      if (res.status === 400 && isJsonValidateFailed(res.text)) {
        // The provider's `failed_generation` text is deliberately not echoed.
        throw new RejectedOutputError(
          "The provider rejected the model output as invalid or truncated JSON (json_validate_failed).",
        );
      }

      if (!res.ok) {
        // 413 is never retried: the same request would be rejected again.
        const hint =
          res.status === 413 ? " (request too large; lower --max-prompt-tokens or LLM_MAX_PROMPT_TOKENS)" : "";
        throw fail(
          `Provider returned HTTP ${res.status}${hint}: ${safeBody(res.text, config.apiKey)}`,
          res.status,
        );
      }

      let parsed: unknown;
      try {
        parsed = JSON.parse(res.text);
      } catch {
        throw fail(`Provider returned a non-JSON body: ${safeBody(res.text, config.apiKey)}`, res.status);
      }

      const choices = (parsed as { choices?: unknown } | null)?.choices;
      const first: unknown = Array.isArray(choices) ? choices[0] : undefined;
      const message = (first as { message?: unknown } | null | undefined)?.message;
      const content = (message as { content?: unknown } | null | undefined)?.content;
      if (typeof content !== "string" || content === "") {
        throw fail(
          `Provider response is missing choices[0].message.content: ${safeBody(res.text, config.apiKey)}`,
          res.status,
        );
      }
      return content;
    }
  }

  return { send };
}
