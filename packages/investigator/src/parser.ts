import { Answer } from "@spectral/schema";

export type ParseOutcome =
  | { ok: true; answer: Answer }
  | { ok: false; messages: string[] };

// Whole-string code fence with an optional language tag: ```json\n...\n```
const FENCE = /^```[A-Za-z0-9_+-]*[ \t]*\r?\n?([\s\S]*?)\r?\n?```$/;

function stripFence(text: string): string {
  const match = FENCE.exec(text);
  return match && match[1] !== undefined ? match[1] : text;
}

function formatPath(path: ReadonlyArray<PropertyKey>): string {
  if (path.length === 0) return "(root)";
  return path.reduce<string>((acc, seg) => {
    if (typeof seg === "number") return `${acc}[${seg}]`;
    const name = String(seg);
    return acc === "" ? name : `${acc}.${name}`;
  }, "");
}

/**
 * Turns raw Model_Output (message content only) into a validated Answer.
 * Never throws: every failure is returned as a list of messages.
 */
export function parseModelOutput(raw: string): ParseOutcome {
  try {
    const text = stripFence(String(raw).trim()).trim();

    let json: unknown;
    try {
      json = JSON.parse(text);
    } catch {
      return { ok: false, messages: ["Model output is not valid JSON."] };
    }

    const result = Answer.safeParse(json);
    if (result.success) return { ok: true, answer: result.data };

    const messages = result.error.issues.map(
      (issue) => `Schema issue at ${formatPath(issue.path)}: ${issue.message}`,
    );
    return {
      ok: false,
      messages: messages.length > 0 ? messages : ["Model output does not match the answer schema."],
    };
  } catch {
    return { ok: false, messages: ["Model output is not valid JSON."] };
  }
}
