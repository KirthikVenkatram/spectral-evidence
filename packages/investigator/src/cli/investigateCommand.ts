import { parseArgs } from "node:util";
import { parseBundle } from "@spectral/schema";
import { parsePromptTokens } from "../config.js";
import { investigate, type InvestigateOptions } from "../investigate.js";

export interface InvestigateCommandDeps extends InvestigateOptions {
  readFile: (path: string) => string;
  writeFile: (path: string, content: string) => void;
  stdout: (text: string) => void;
  stderr: (text: string) => void;
}

export const INVESTIGATE_USAGE =
  'Usage: spectral-investigator investigate --bundle <file> --question "<text>" [--out <file>] [--max-prompt-tokens <n>]\n';

function message(err: unknown): string {
  return err instanceof Error ? err.message : String(err);
}

/** Runs the investigate command and returns the process exit code. Never throws. */
export async function run(argv: readonly string[], deps: InvestigateCommandDeps): Promise<number> {
  const { readFile, writeFile, stdout, stderr, ...options } = deps;

  let values: { bundle?: string; question?: string; out?: string; "max-prompt-tokens"?: string };
  try {
    ({ values } = parseArgs({
      args: [...argv],
      options: {
        bundle: { type: "string" },
        question: { type: "string" },
        out: { type: "string" },
        "max-prompt-tokens": { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (err) {
    stderr(`${message(err)}\n${INVESTIGATE_USAGE}`);
    return 2;
  }

  if (values.bundle === undefined || values.question === undefined) {
    stderr(`Missing required option: --bundle and --question are both required.\n${INVESTIGATE_USAGE}`);
    return 2;
  }
  const { bundle: bundlePath, question, out } = values;

  let maxPromptTokens: number | undefined;
  if (values["max-prompt-tokens"] !== undefined) {
    maxPromptTokens = parsePromptTokens(values["max-prompt-tokens"]);
    if (maxPromptTokens === undefined) {
      stderr(`--max-prompt-tokens must be a positive integer.\n${INVESTIGATE_USAGE}`);
      return 2;
    }
  }

  let text: string;
  try {
    text = readFile(bundlePath);
  } catch (err) {
    stderr(`Cannot read bundle file ${bundlePath}: ${message(err)}\n`);
    return 1;
  }

  let json: unknown;
  try {
    json = JSON.parse(text);
  } catch (err) {
    stderr(`Bundle file ${bundlePath} is not valid JSON: ${message(err)}\n`);
    return 1;
  }

  const parsed = parseBundle(json);
  if (!parsed.success) {
    const lines = parsed.issues.map((i) => `  ${i.path === "" ? "(root)" : i.path}: ${i.message}`);
    stderr(`Bundle file ${bundlePath} is not a valid evidence bundle:\n${lines.join("\n")}\n`);
    return 1;
  }

  let output: string;
  try {
    const result = await investigate(parsed.data, question, {
      ...options,
      ...(maxPromptTokens !== undefined ? { maxPromptTokens } : {}),
    });
    output = `${JSON.stringify(result, null, 2)}\n`;
  } catch (err) {
    stderr(`${message(err)}\n`);
    return 1;
  }

  if (out === undefined) {
    stdout(output);
    return 0;
  }
  try {
    writeFile(out, output);
  } catch (err) {
    stderr(`Cannot write output file ${out}: ${message(err)}\n`);
    return 1;
  }
  stdout(`${out}\n`);
  return 0;
}
