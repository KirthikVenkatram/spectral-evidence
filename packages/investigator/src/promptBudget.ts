import { buildPrompt, renderItem, STUB_TEXT, type PromptInput, type RenderOptions } from "./prompt.js";
import type { ChatMessage } from "./providerClient.js";

export { DEFAULT_MAX_PROMPT_TOKENS } from "./config.js";
export { STUB_TEXT } from "./prompt.js";

/** Progressively tighter log tails, tried in order before any item is stubbed. */
export const LOG_TIERS: ReadonlyArray<{ maxLines: number; maxChars: number }> = [
  { maxLines: 50, maxChars: 4000 },
  { maxLines: 25, maxChars: 2000 },
  { maxLines: 12, maxChars: 1000 },
  { maxLines: 6, maxChars: 500 },
];

/** Characters per token used by the estimate. Deliberately conservative (3) because Groq counts more than chars/4. */
export const CHARS_PER_TOKEN = 3;

/** Rough token estimate: characters of all message contents divided by 3, rounded up. */
export function estimateTokens(messages: readonly ChatMessage[]): number {
  let chars = 0;
  for (const m of messages) chars += m.content.length;
  return Math.ceil(chars / CHARS_PER_TOKEN);
}

export interface FittedPrompt {
  messages: ChatMessage[];
  estimatedTokens: number;
  /** Sorted IDs of evidence items rendered differently from the baseline. */
  trimmedEvidenceIds: string[];
  /** True when the prompt is still above the budget after every permitted reduction. */
  overBudget: boolean;
}

/**
 * Builds the prompt and, when it is over `maxTokens`, shrinks it in this order:
 * (1) tighter log tails, (2) stub the content of items no classifier claim cites, largest first.
 * Classifier-cited items are never stubbed. Only the rendered text changes, never the bundle.
 */
export function fitPromptToBudget(
  input: PromptInput,
  maxTokens: number,
  /** Completion tokens reserved out of the budget (`max_tokens`). Prompt estimate + this must fit. */
  reservedTokens = 0,
): FittedPrompt {
  const promptLimit = maxTokens - reservedTokens;
  const baseInput: PromptInput = { ...input };
  delete baseInput.render;

  const finish = (render: RenderOptions | undefined, messages: ChatMessage[]): FittedPrompt => {
    const trimmed: string[] = [];
    if (render !== undefined) {
      for (const item of input.bundle.evidence) {
        if (renderItem(item, render) !== renderItem(item)) trimmed.push(item.id);
      }
    }
    const estimatedTokens = estimateTokens(messages);
    return {
      messages,
      estimatedTokens,
      trimmedEvidenceIds: trimmed.sort(),
      overBudget: estimatedTokens > promptLimit,
    };
  };

  const baseline = buildPrompt(baseInput);
  if (estimateTokens(baseline) <= promptLimit) return finish(undefined, baseline);

  // Step 1: cut log tails further.
  let last: { render: RenderOptions; messages: ChatMessage[] } | undefined;
  for (const logLimit of LOG_TIERS) {
    const render: RenderOptions = { logLimit };
    const messages = buildPrompt({ ...baseInput, render });
    last = { render, messages };
    if (estimateTokens(messages) <= promptLimit) return finish(render, messages);
  }
  const tier = last?.render.logLimit;

  // Step 2: stub items no classifier claim cites, largest first.
  const cited = new Set<string>();
  for (const claim of input.findings.claims) {
    for (const c of claim.citations) cited.add(c.evidenceId);
  }
  const candidates = input.bundle.evidence
    .filter((e) => !cited.has(e.id) && e.content.length > STUB_TEXT.length)
    .sort((a, b) => b.content.length - a.content.length || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0));

  const stubIds = new Set<string>();
  let current = last ?? { render: {}, messages: baseline };
  for (const item of candidates) {
    stubIds.add(item.id);
    const render: RenderOptions = { ...(tier ? { logLimit: tier } : {}), stubIds: new Set(stubIds) };
    current = { render, messages: buildPrompt({ ...baseInput, render }) };
    if (estimateTokens(current.messages) <= promptLimit) break;
  }
  return finish(current.render, current.messages);
}
