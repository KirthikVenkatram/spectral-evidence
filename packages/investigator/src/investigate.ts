import { classify } from "@spectral/classifier";
import type { Answer, EvidenceBundle } from "@spectral/schema";
import { normalizeCannotEstablish } from "./cannotEstablish.js";
import { loadLlmConfig, readDotEnv } from "./config.js";
import { applyLevelCap } from "./levelCap.js";
import { parseModelOutput } from "./parser.js";
import { buildPrompt } from "./prompt.js";
import type { InvestigationResult, Provenance } from "./provenance.js";
import { createProviderClient, type ChatMessage } from "./providerClient.js";
import { redactEvidence } from "./redact.js";
import { validateAttempt } from "./validate.js";

export interface InvestigateOptions {
  fetch?: typeof fetch;
  clock?: () => Date;
  sleep?: (ms: number) => Promise<void>;
  /** Defaults to process.env. Lets tests supply config without touching the environment. */
  env?: NodeJS.ProcessEnv;
  /** Defaults to readDotEnv, which opens only ./.env. */
  readEnvFile?: () => string | undefined;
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

  const config = loadLlmConfig(options.env ?? process.env, options.readEnvFile ?? readDotEnv);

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
  });

  async function attempt(messages: ChatMessage[]): Promise<AttemptOutcome> {
    const raw = await client.send(messages);
    const parsed = parseModelOutput(raw);
    if (!parsed.ok) return { ok: false, messages: parsed.messages };
    return validateAttempt({ parsed: parsed.answer, bundle: redacted, findings, question });
  }

  const clock = options.clock ?? (() => new Date());
  const finish = (answer: Answer, attempts: 1 | 2, levelCapChanged: boolean): InvestigationResult => {
    const provenance: Provenance = {
      model: config.model,
      providerHost: new URL(config.baseUrl).host,
      timestamp: clock().toISOString(),
      attempts,
      levelCapChanged,
    };
    return { answer, provenance };
  };

  const first = buildPrompt({ bundle: redacted, findings, question });
  const outcome1 = await attempt(first);
  if (outcome1.ok) {
    const capped = applyLevelCap(outcome1.answer, findings.claims);
    return finish(capped.answer, 1, capped.changed);
  }

  const second = buildPrompt({
    bundle: redacted,
    findings,
    question,
    retry: { previousMessages: first, failureMessages: outcome1.messages },
  });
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
  return finish(silent, 2, false);
}
