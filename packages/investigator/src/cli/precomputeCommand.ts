import { parseArgs } from "node:util";
import { isAbsolute, join, resolve } from "node:path";
import { classify } from "@spectral/classifier";
import { hashContent, parseBundle, withoutEvidence, type EvidenceBundle } from "@spectral/schema";
import { parsePromptTokens } from "../config.js";
import { investigate, type InvestigateOptions } from "../investigate.js";
import { AnswerIndex, PrecomputedAnswer, type AnswerIndexEntry } from "@spectral/schema";
import { QuestionsManifest } from "./manifest.js";

/** The subset of node:fs/promises the command uses, injectable for tests. */
export interface PrecomputeFs {
  readFile(path: string): Promise<string>;
  writeFile(path: string, data: string): Promise<void>;
  mkdir(path: string, options: { recursive: true }): Promise<unknown>;
  rename(from: string, to: string): Promise<void>;
  readdir(path: string): Promise<string[]>;
  rm(path: string, options: { force: true }): Promise<void>;
}

export interface PrecomputeDeps extends InvestigateOptions {
  fs: PrecomputeFs;
  stdout: { write(text: string): unknown };
  stderr: { write(text: string): unknown };
  /** Directory that manifest, bundle and output paths are resolved against. */
  cwd: string;
}

/** Sized for the Groq free tier tokens-per-minute limit. */
export const DEFAULT_MIN_INTERVAL_MS = 45000;
const INDEX_FILE = "index.json";
const SAFE_BUNDLE_ID = /^[A-Za-z0-9][A-Za-z0-9._-]*$/;

const USAGE =
  "Usage: precompute --manifest <file> --out <dir> [--min-interval-ms <n>] [--max-prompt-tokens <n>]\n";

/** First 12 lowercase hex characters of the SHA-256 of the UTF-8 question. */
export function questionHash(question: string): string {
  return hashContent(question).slice(0, 12);
}

export function fullFileName(bundleId: string, hash: string): string {
  return `${bundleId}.${hash}.full.json`;
}

export function variantFileName(bundleId: string, hash: string, evidenceId: string): string {
  return `${bundleId}.${hash}.without-${evidenceId}.json`;
}

const byCodeUnit = (a: string, b: string): number => (a < b ? -1 : a > b ? 1 : 0);

const errorMessage = (e: unknown): string => (e instanceof Error ? e.message : String(e));

const isNotFound = (e: unknown): boolean =>
  typeof e === "object" && e !== null && (e as { code?: unknown }).code === "ENOENT";

const defaultSleep = (ms: number): Promise<void> => new Promise((r) => setTimeout(r, ms));

interface Job {
  bundle: EvidenceBundle;
  question: string;
  file: string;
  removedEvidenceId: string | null;
}

export async function run(argv: string[], deps: PrecomputeDeps): Promise<number> {
  const { fs, stdout, stderr } = deps;

  let values: { manifest?: string; out?: string; "min-interval-ms"?: string; "max-prompt-tokens"?: string };
  try {
    ({ values } = parseArgs({
      args: argv,
      options: {
        manifest: { type: "string" },
        out: { type: "string" },
        "min-interval-ms": { type: "string" },
        "max-prompt-tokens": { type: "string" },
      },
      strict: true,
      allowPositionals: false,
    }));
  } catch (e) {
    stderr.write(`${errorMessage(e)}\n${USAGE}`);
    return 2;
  }
  if (values.manifest === undefined || values.manifest === "" || values.out === undefined || values.out === "") {
    stderr.write(`Missing required option.\n${USAGE}`);
    return 2;
  }
  let minInterval = DEFAULT_MIN_INTERVAL_MS;
  if (values["min-interval-ms"] !== undefined) {
    const raw = values["min-interval-ms"];
    if (!/^\d+$/.test(raw)) {
      stderr.write(`--min-interval-ms must be a non-negative integer.\n${USAGE}`);
      return 2;
    }
    minInterval = Number(raw);
  }
  let maxPromptTokens: number | undefined;
  if (values["max-prompt-tokens"] !== undefined) {
    maxPromptTokens = parsePromptTokens(values["max-prompt-tokens"]);
    if (maxPromptTokens === undefined) {
      stderr.write(`--max-prompt-tokens must be a positive integer.\n${USAGE}`);
      return 2;
    }
  }

  const at = (p: string): string => (isAbsolute(p) ? p : resolve(deps.cwd, p));
  const outDir = at(values.out);

  // Pre-flight: validate the manifest and every bundle before any provider request.
  const manifestPath = at(values.manifest);
  let manifest: QuestionsManifest;
  try {
    const parsed = QuestionsManifest.safeParse(JSON.parse(await fs.readFile(manifestPath)));
    if (!parsed.success) {
      const issues = parsed.error.issues.map((i) => `  ${i.path.join(".") || "(root)"}: ${i.message}`).join("\n");
      stderr.write(`Invalid manifest ${manifestPath}:\n${issues}\n`);
      return 1;
    }
    manifest = parsed.data;
  } catch (e) {
    stderr.write(`Cannot read manifest ${manifestPath}: ${errorMessage(e)}\n`);
    return 1;
  }

  const bundles = new Map<string, EvidenceBundle>();
  const failures: string[] = [];
  for (const entry of manifest.bundles) {
    const path = at(entry.bundle);
    if (bundles.has(path)) continue;
    try {
      const result = parseBundle(JSON.parse(await fs.readFile(path)));
      if (!result.success) {
        const issues = result.issues.map((i) => `    ${i.path || "(root)"}: ${i.message}`).join("\n");
        failures.push(`Invalid bundle ${path}:\n${issues}`);
      } else if (!SAFE_BUNDLE_ID.test(result.data.bundleId)) {
        failures.push(`Invalid bundle ${path}: bundleId "${result.data.bundleId}" is not usable in a file name`);
      } else {
        bundles.set(path, result.data);
      }
    } catch (e) {
      failures.push(`Cannot read bundle ${path}: ${errorMessage(e)}`);
    }
  }
  if (failures.length > 0) {
    stderr.write(`${failures.join("\n")}\n`);
    return 1;
  }

  // Build the job list: one Full_Answer plus one Variant_Answer per cited evidence ID.
  const jobs: Job[] = [];
  for (const entry of manifest.bundles) {
    const bundle = bundles.get(at(entry.bundle))!;
    const cited = new Set<string>();
    for (const claim of classify(bundle).claims) {
      for (const c of claim.citations) cited.add(c.evidenceId);
    }
    const ids = [...cited].sort(byCodeUnit);
    for (const question of entry.questions) {
      const hash = questionHash(question);
      jobs.push({ bundle, question, file: fullFileName(bundle.bundleId, hash), removedEvidenceId: null });
      for (const id of ids) {
        jobs.push({
          bundle,
          question,
          file: variantFileName(bundle.bundleId, hash, id),
          removedEvidenceId: id,
        });
      }
    }
  }

  // Enforce the minimum interval between provider requests with one shared closure.
  const clock = deps.clock ?? (() => new Date());
  const sleep = deps.sleep ?? defaultSleep;
  const baseFetch = deps.fetch ?? globalThis.fetch;
  let lastRequestAt: number | undefined;
  const throttledFetch = (async (...args: Parameters<typeof fetch>) => {
    if (lastRequestAt !== undefined) {
      const wait = minInterval - (clock().getTime() - lastRequestAt);
      if (wait > 0) await sleep(wait);
    }
    lastRequestAt = clock().getTime();
    return baseFetch(...args);
  }) as typeof fetch;
  const investigateOptions: InvestigateOptions = {
    ...deps,
    fetch: throttledFetch,
    sleep,
    clock,
    ...(maxPromptTokens !== undefined ? { maxPromptTokens } : {}),
  };

  await fs.mkdir(outDir, { recursive: true });

  const unreadable = new Set<string>();
  let written = 0;
  let skipped = 0;
  let silent = 0;
  let providerError: string | undefined;

  const writeAtomic = async (path: string, text: string): Promise<void> => {
    const tmp = `${path}.tmp`;
    try {
      await fs.writeFile(tmp, text);
      await fs.rename(tmp, path);
    } catch (e) {
      await fs.rm(tmp, { force: true }).catch(() => undefined);
      throw e;
    }
  };

  /** Returns the parsed file, "absent", or "unreadable". */
  const readExisting = async (name: string): Promise<PrecomputedAnswer | "absent" | "unreadable"> => {
    let text: string;
    try {
      text = await fs.readFile(join(outDir, name));
    } catch (e) {
      return isNotFound(e) ? "absent" : "unreadable";
    }
    try {
      const parsed = PrecomputedAnswer.safeParse(JSON.parse(text));
      return parsed.success ? parsed.data : "unreadable";
    } catch {
      return "unreadable";
    }
  };

  for (const job of jobs) {
    const existing = await readExisting(job.file);
    if (existing === "unreadable") {
      unreadable.add(job.file);
      continue;
    }
    if (existing !== "absent") {
      skipped += 1;
      continue;
    }

    let target = job.bundle;
    if (job.removedEvidenceId !== null) {
      const challenged = withoutEvidence(job.bundle, job.removedEvidenceId);
      if (!challenged.success) {
        providerError = `Cannot remove ${job.removedEvidenceId}: ${challenged.issues.map((i) => i.message).join("; ")}`;
        break;
      }
      target = challenged.data;
    }

    try {
      const result = await investigate(target, job.question, {
        ...investigateOptions,
        ...(job.removedEvidenceId !== null ? { removedEvidenceId: job.removedEvidenceId } : {}),
      });
      const record: PrecomputedAnswer = {
        bundleId: job.bundle.bundleId,
        question: job.question,
        removedEvidenceId: job.removedEvidenceId,
        answer: result.answer,
        provenance: result.provenance,
      };
      await writeAtomic(join(outDir, job.file), `${JSON.stringify(PrecomputedAnswer.parse(record), null, 2)}\n`);
      written += 1;
      if (result.answer.silent) silent += 1;
    } catch (e) {
      providerError = errorMessage(e);
      break;
    }
  }

  // Build index.json from the answer files present, sorted by file name.
  let names: string[] = [];
  try {
    names = await fs.readdir(outDir);
  } catch (e) {
    stderr.write(`Cannot list ${outDir}: ${errorMessage(e)}\n`);
    return 1;
  }
  const entries: AnswerIndexEntry[] = [];
  for (const name of names.filter((n) => n.endsWith(".json") && n !== INDEX_FILE).sort(byCodeUnit)) {
    const record = await readExisting(name);
    if (record === "absent" || record === "unreadable") {
      unreadable.add(name);
      continue;
    }
    entries.push({
      file: name,
      bundleId: record.bundleId,
      question: record.question,
      removedEvidenceId: record.removedEvidenceId,
      verdict: record.answer.verdict,
      silent: record.answer.silent,
    });
  }
  try {
    await writeAtomic(join(outDir, INDEX_FILE), `${JSON.stringify(AnswerIndex.parse(entries), null, 2)}\n`);
  } catch (e) {
    stderr.write(`Cannot write ${INDEX_FILE}: ${errorMessage(e)}\n`);
    return 1;
  }

  for (const name of [...unreadable].sort(byCodeUnit)) {
    stderr.write(`Unreadable existing file left unchanged: ${name}\n`);
  }
  if (providerError !== undefined) stderr.write(`Precompute stopped: ${providerError}\n`);
  stdout.write(`Precompute: ${written} written, ${skipped} skipped, ${silent} silent. Index: ${entries.length} entries.\n`);

  return providerError !== undefined || unreadable.size > 0 ? 1 : 0;
}
