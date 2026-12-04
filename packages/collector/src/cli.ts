import { parseArgs } from "node:util";
import type { EvidenceBundle } from "@spectral/schema";
import { runCollection, type CollectionResult } from "./collect.js";
import { ContextNotFoundError, createKubeClient, type KubeClient } from "./kubeClient.js";
import type { CliOptions } from "./options.js";
import { writeBundleFile } from "./write.js";

export const DEFAULT_LOG_TAIL = 200;

export const USAGE = `Usage: spectral collect --context <name> --namespace <ns> --pod <name> [options]

Options:
  --context <name>      kubeconfig context to read from (required)
  --namespace <ns>      namespace of the pod (required)
  --pod <name>          pod name (required)
  --deployment <name>   Deployment to read when the pod no longer exists
  --out <path>          output file (default: ./bundle-<pod>-<collectedAt>.json)
  --log-tail <n>        log lines per container, positive integer (default: ${DEFAULT_LOG_TAIL})
`;

/** Thrown for invalid command-line usage. The message names the problem. */
export class CliUsageError extends Error {
  constructor(message: string) {
    super(message);
    this.name = "CliUsageError";
  }
}

const REQUIRED = ["context", "namespace", "pod"] as const;

export function parseCliArgs(argv: readonly string[]): CliOptions {
  let parsed;
  try {
    parsed = parseArgs({
      args: [...argv],
      allowPositionals: true,
      strict: true,
      options: {
        context: { type: "string" },
        namespace: { type: "string" },
        pod: { type: "string" },
        deployment: { type: "string" },
        out: { type: "string" },
        "log-tail": { type: "string" },
      },
    });
  } catch (e) {
    const msg = e instanceof Error ? e.message : String(e);
    throw new CliUsageError(`${msg}\n\n${USAGE}`);
  }

  const [sub, ...rest] = parsed.positionals;
  if (sub !== "collect") {
    const what = sub === undefined ? "missing subcommand" : `unknown subcommand "${sub}"`;
    throw new CliUsageError(`${what}\n\n${USAGE}`);
  }
  if (rest.length > 0) {
    throw new CliUsageError(`unexpected argument "${rest[0]}"\n\n${USAGE}`);
  }

  const v = parsed.values;
  for (const name of REQUIRED) {
    const value = v[name];
    if (value === undefined || value === "") {
      throw new CliUsageError(`missing required option --${name}\n\n${USAGE}`);
    }
  }

  let logTail = DEFAULT_LOG_TAIL;
  const rawTail = v["log-tail"];
  if (rawTail !== undefined) {
    const n = Number(rawTail);
    if (!/^\d+$/.test(rawTail) || !Number.isSafeInteger(n) || n < 1) {
      throw new CliUsageError(
        `--log-tail must be a positive integer (1 or greater, up to ${Number.MAX_SAFE_INTEGER}); got "${rawTail}"`,
      );
    }
    logTail = n;
  }

  const opts: CliOptions = {
    context: v.context as string,
    namespace: v.namespace as string,
    pod: v.pod as string,
    logTail,
  };
  if (v.deployment !== undefined) opts.deployment = v.deployment;
  if (v.out !== undefined) opts.out = v.out;
  return opts;
}

const HELP_FLAGS = new Set(["--help", "-h"]);

/**
 * True when `--help` or `-h` appears anywhere in argv, or `help` is the first argument.
 * A later `help` is a value (for example `--pod help`), not a request for help.
 */
function wantsHelp(argv: readonly string[]): boolean {
  return argv[0] === "help" || argv.some((a) => HELP_FLAGS.has(a));
}

export function defaultOutputPath(pod: string, collectedAt: string): string {
  return `./bundle-${pod}-${collectedAt.replaceAll(":", "-")}.json`;
}

export interface MainDeps {
  createClient?: (context: string) => KubeClient;
  writer?: (path: string, bundle: EvidenceBundle) => Promise<void>;
  stdout?: (text: string) => void;
  stderr?: (text: string) => void;
}

/** Runs the CLI and returns the process exit code. Never calls process.exit. */
export async function main(argv: readonly string[], deps: MainDeps = {}): Promise<number> {
  const out = deps.stdout ?? ((t: string) => void process.stdout.write(t));
  const err = deps.stderr ?? ((t: string) => void process.stderr.write(t));
  const createClient = deps.createClient ?? ((c: string) => createKubeClient(c));
  const writer = deps.writer ?? writeBundleFile;

  if (wantsHelp(argv)) {
    out(USAGE);
    return 0;
  }

  let opts: CliOptions;
  try {
    opts = parseCliArgs(argv);
  } catch (e) {
    err(`${e instanceof Error ? e.message : String(e)}\n`);
    return 2;
  }

  let client: KubeClient;
  try {
    client = createClient(opts.context);
  } catch (e) {
    if (e instanceof ContextNotFoundError) {
      err(`Error: kubeconfig context "${opts.context}" was not found.\n`);
    } else {
      err(`Error: could not create Kubernetes client for context "${opts.context}": ${e instanceof Error ? e.message : String(e)}\n`);
    }
    return 1;
  }

  let result: CollectionResult;
  try {
    result = await runCollection(opts, client);
  } catch (e) {
    err(`Error: collection failed: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }
  if (!result.ok) {
    err(`Error: step "${result.step}" failed: ${result.message}\n`);
    for (const issue of result.issues ?? []) err(`  - ${issue}\n`);
    return 1;
  }

  const { bundle, redactedCount } = result;
  const path = opts.out ?? defaultOutputPath(opts.pod, bundle.collectedAt);
  try {
    await writer(path, bundle);
  } catch (e) {
    err(`Error: step "write bundle" failed: ${e instanceof Error ? e.message : String(e)}\n`);
    return 1;
  }

  out(
    `Bundle written to ${path}\n` +
      `  evidence items: ${bundle.evidence.length}\n` +
      `  missing evidence: ${bundle.missingEvidence.length}\n` +
      `  redactions: ${redactedCount}\n`,
  );
  return 0;
}
