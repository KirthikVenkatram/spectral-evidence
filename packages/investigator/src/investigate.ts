import { classify } from "@spectral/classifier";
import type { Answer, EvidenceBundle, InvestigationResult, Provenance } from "@spectral/schema";
import { normalizeCannotEstablish } from "./cannotEstablish.js";
import { loadLlmConfig, loadMaxCompletionTokens, loadMaxPromptTokens, readDotEnv } from "./config.js";
import { redact } from "@spectral/collector";
import { applyLevelCap } from "./levelCap.js";
import { parseModelOutput } from "./parser.js";
import { fitPromptToBudget, type FittedPrompt } from "./promptBudget.js";
import { createProviderClient, RejectedOutputError, type ChatMessage } from "./providerClient.js";
import { redactEvidence } from "./redact.js";
import { snapClaims } from "./snap.js";
import { validateAttempt } from "./validate.js";

export interface InvestigateOptions {
  fetch?: typeof fetch;
  clock?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Defaults to process.env. Lets tests supply config without touching the environment. */
  env?: NodeJS.ProcessEnv;
  /** Defaults to readDotEnv, which opens only ./.env. */
  readEnvFile?: () => string | undefined;
  /** Prompt token budget. Overrides LLM_MAX_PROMPT_TOKENS. Default 4500. */
  maxPromptTokens?: number;
  /** `max_tokens` sent on every request, counted against the prompt budget. Overrides LLM_MAX_COMPLETION_TOKENS. Default 2500. */
  maxCompletionTokens?: number;
  /** ID of the evidence item removed from `bundle` by withoutEvidence. Named in the prompt. */
  removedEvidenceId?: string;
}

const SILENT_NOTICE = "The answer could not be validated against the evidence after one retry.";

const defaultSleep = (ms: number): Promise<void> => new Promise((resolve) => setTimeout(resolve, ms));

type AttemptOutcome = { ok: true; answer: Answer } | { ok: false; messages: string[] };

export async function investigate(
  bundle: EvidenceBundle,
  question: string,
  options: InvestigateOptions = {},
): Promise<InvestigationResult> {
  if (question.trim() === "") {
    throw new Error("question must not be blank");
  }

  const env = options.env ?? process.env;
  const readEnvFile = options.readEnvFile ?? readDotEnv;
  const config = loadLlmConfig(env, readEnvFile);
  const maxPromptTokens = options.maxPromptTokens ?? loadMaxPromptTokens(env, readEnvFile);
  if (!Number.isSafeInteger(maxPromptTokens) || maxPromptTokens <= 0) {
    throw new Error("maxPromptTokens is invalid: expected a positive integer");
  }
  const maxCompletionTokens = options.maxCompletionTokens ?? loadMaxCompletionTokens(env, readEnvFile);
  if (!Number.isSafeInteger(maxCompletionTokens) || maxCompletionTokens <= 0) {
    throw new Error("maxCompletionTokens is invalid: expected a positive integer");
  }

  // Redact first, then classify the redacted bundle so classifier quotes can never
  // carry an unredacted secret into the prompt. The same bundle is used to validate.
  const { bundle: redacted, changedCount } = redactEvidence(bundle);
  if (changedCount > 0) {
    process.stderr.write(`Redacted secrets in ${changedCount} evidence item(s) before sending to the provider.\n`);
  }
  const findings = classify(redacted);

  const client = createProviderClient({
    fetch: options.fetch ?? globalThis.fetch,
    sleep: options.sleep ?? defaultSleep,
    config,
    maxCompletionTokens,
  });

  // Trimming applies to the rendered prompt only. Quotes are validated against `redacted` in full.
  let lastFit: FittedPrompt | undefined;
  const fit = (retry?: { previousMessages: ChatMessage[]; failureMessages: string[] }): ChatMessage[] => {
    const fitted = fitPromptToBudget(
      {
        bundle: redacted,
        findings,
        question,
        ...(retry ? { retry } : {}),
        ...(options.removedEvidenceId !== undefined ? { removedEvidenceId: options.removedEvidenceId } : {}),
      },
      maxPromptTokens,
      maxCompletionTokens,
    );
    if (fitted.overBudget) {
      process.stderr.write(
        `Prompt estimated at ${fitted.estimatedTokens} tokens plus ${maxCompletionTokens} completion tokens exceeds the budget of ${maxPromptTokens} after trimming.\n`,
      );
    }
    lastFit = fitted;
    return fitted.messages;
  };

  // Quotes snapped in the last attempt sent (whitespace-only corrections, Requirement 21).
  let lastSnapped = 0;

  async function attempt(messages: ChatMessage[]): Promise<AttemptOutcome> {
    let raw: string;
    try {
      raw = await client.send(messages);
    } catch (err) {
      // A provider-side JSON rejection is a failed Attempt. Every other error propagates.
      if (err instanceof RejectedOutputError) {
        lastSnapped = 0;
        return { ok: false, messages: [err.message] };
      }
      throw err;
    }
    const parsed = parseModelOutput(raw);
    lastSnapped = 0;
    let outcome: AttemptOutcome;
    if (parsed.ok) {
      // Snap before validation. The validator stays strict and checks the snapped quotes.
      const snapped = snapClaims(redacted, parsed.answer.claims);
      lastSnapped = snapped.snapped;
      outcome = validateAttempt({
        parsed: { ...parsed.answer, claims: snapped.claims },
        bundle: redacted,
        findings,
        question,
      });
    } else {
      outcome = { ok: false, messages: parsed.messages };
    }
    // Failure messages quote the model's own output. They feed the retry prompt and the
    // provenance, so redact them once here before either use.
    return outcome.ok ? outcome : { ok: false, messages: outcome.messages.map((m) => redact(m).text) };
  }

  const clock = options.clock ?? (() => new Date());
  const finish = (
    answer: Answer,
    attempts: 1 | 2,
    levelCapChanged: boolean,
    failureReasons: string[] = [],
  ): InvestigationResult => {
    const provenance: Provenance = {
      model: config.model,
      providerHost: new URL(config.baseUrl).host,
      timestamp: clock().toISOString(),
      attempts,
      levelCapChanged,
      promptTrimmed: (lastFit?.trimmedEvidenceIds.length ?? 0) > 0,
      trimmedEvidenceIds: lastFit?.trimmedEvidenceIds ?? [],
      failureReasons,
      quotesSnapped: lastSnapped,
    };
    return { answer, provenance };
  };

  const first = fit();
  const outcome1 = await attempt(first);
  if (outcome1.ok) {
    const capped = applyLevelCap(outcome1.answer, findings.claims);
    return finish(capped.answer, 1, capped.changed);
  }

  const second = fit({ previousMessages: first, failureMessages: outcome1.messages });
  const outcome2 = await attempt(second);
  if (outcome2.ok) {
    const capped = applyLevelCap(outcome2.answer, findings.claims);
    return finish(capped.answer, 2, capped.changed);
  }

  const silent: Answer = {
    question,
    verdict: "SILENT",
    claims: [],
    cannotEstablish: [SILENT_NOTICE, ...normalizeCannotEstablish(findings.cannotEstablish)],
    silent: true,
  };
  const reasons = [
    ...outcome1.messages.map((m) => `attempt 1: ${m}`),
    ...outcome2.messages.map((m) => `attempt 2: ${m}`),
  ].map((m) => redact(m).text);
  return finish(silent, 2, false, reasons);
}
