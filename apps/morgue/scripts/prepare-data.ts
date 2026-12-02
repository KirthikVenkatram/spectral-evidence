import { copyFile, mkdir, readFile, readdir, rm, writeFile } from "node:fs/promises";
import { basename, dirname, join, resolve } from "node:path";
import { fileURLToPath, pathToFileURL } from "node:url";
import {
  AnswerIndex,
  PrecomputedAnswer,
  parseBundle,
  validateCitations,
  verifyManifest,
  withoutEvidence,
  type EvidenceBundle,
} from "@spectral/schema";

/** One problem found in the data set. Messages never contain evidence content. */
export interface DataIssue {
  file: string;
  message: string;
}

/** Index file name used in issue reports. */
const INDEX_FILE = "index.json";

/** Schema issue paths come from schema keys; strip anything that is not a plain path character. */
function safePath(path: string): string {
  const cleaned = path.replace(/[^A-Za-z0-9_.[\]-]/g, "?");
  return cleaned === "" ? "(root)" : cleaned.slice(0, 80);
}

/**
 * Pure core of the prepare-data script. Checks bundles, the answer index and answer files
 * against each other without touching the filesystem.
 * Messages use only file names, IDs and fixed templates, never evidence content.
 */
export function checkDataSet(
  bundles: Map<string, unknown>,
  answerIndex: unknown,
  answerFiles: Map<string, unknown>,
): DataIssue[] {
  const issues: DataIssue[] = [];
  const validBundles = new Map<string, EvidenceBundle>();

  for (const [file, raw] of bundles) {
    const parsed = parseBundle(raw);
    if (!parsed.success) {
      for (const issue of parsed.issues) {
        issues.push({ file, message: `bundle schema invalid at ${safePath(issue.path)}` });
      }
      continue;
    }
    const verified = verifyManifest(parsed.data);
    if (!verified.ok) {
      for (const m of verified.mismatches) {
        issues.push({ file, message: `manifest ${m.reason} for evidence ${m.evidenceId}` });
      }
      continue;
    }
    if (validBundles.has(parsed.data.bundleId)) {
      issues.push({ file, message: `duplicate bundleId ${parsed.data.bundleId}` });
      continue;
    }
    validBundles.set(parsed.data.bundleId, parsed.data);
  }

  const index = AnswerIndex.safeParse(answerIndex);
  if (!index.success) {
    for (const issue of index.error.issues) {
      issues.push({ file: INDEX_FILE, message: `answer index invalid at ${safePath(issue.path.map(String).join("."))}` });
    }
    return issues;
  }

  for (const entry of index.data) {
    const raw = answerFiles.get(entry.file);
    if (raw === undefined) {
      issues.push({ file: entry.file, message: "answer file listed in index does not exist" });
      continue;
    }

    const answerResult = PrecomputedAnswer.safeParse(raw);
    if (!answerResult.success) {
      for (const issue of answerResult.error.issues) {
        issues.push({ file: entry.file, message: `answer schema invalid at ${safePath(issue.path.map(String).join("."))}` });
      }
      continue;
    }
    const answer = answerResult.data;

    let consistent = true;
    const mismatch = (field: string): void => {
      consistent = false;
      issues.push({ file: entry.file, message: `index ${field} does not match answer file` });
    };
    if (answer.bundleId !== entry.bundleId) mismatch("bundleId");
    if (answer.question !== entry.question) mismatch("question");
    if (answer.removedEvidenceId !== entry.removedEvidenceId) mismatch("removedEvidenceId");
    if (answer.answer.verdict !== entry.verdict) mismatch("verdict");
    if (answer.answer.silent !== entry.silent) mismatch("silent");
    if (!consistent) continue;

    const bundle = validBundles.get(entry.bundleId);
    if (bundle === undefined) {
      issues.push({ file: entry.file, message: `no valid bundle for bundleId ${entry.bundleId}` });
      continue;
    }

    let target: EvidenceBundle = bundle;
    if (entry.removedEvidenceId !== null) {
      const removed = withoutEvidence(bundle, entry.removedEvidenceId);
      if (!removed.success) {
        issues.push({ file: entry.file, message: `removedEvidenceId ${entry.removedEvidenceId} is not in bundle ${entry.bundleId}` });
        continue;
      }
      target = removed.data;
    }

    const citations = validateCitations(target, answer.answer.claims);
    if (!citations.ok) {
      for (const c of citations.issues) {
        const where = c.evidenceId === null ? "" : ` citing ${c.evidenceId}`;
        issues.push({ file: entry.file, message: `claim ${c.claimId}${where}: ${c.reason}` });
      }
    }
  }

  return issues;
}

export interface PrepareDataOptions {
  fixturesDir: string;
  publicDataDir: string;
}

/** Reads and parses a JSON file. A failure becomes an issue; parser error text is never echoed. */
async function readJson(path: string, label: string, issues: DataIssue[]): Promise<unknown> {
  let text: string;
  try {
    text = await readFile(path, "utf8");
  } catch {
    issues.push({ file: label, message: "file could not be read" });
    return undefined;
  }
  try {
    return JSON.parse(text) as unknown;
  } catch {
    issues.push({ file: label, message: "file is not valid JSON" });
    return undefined;
  }
}

/**
 * I/O shell: reads fixtures and answer files, runs `checkDataSet`, and on success copies bundles
 * to `public/data/bundles/` and writes `bundles/index.json`. Prints file paths and issues only.
 * Sets `process.exitCode` to 1 on any issue.
 */
export async function run(options: PrepareDataOptions): Promise<void> {
  const { fixturesDir, publicDataDir } = options;
  const issues: DataIssue[] = [];

  const bundleNames = (await readdir(fixturesDir)).filter((n) => n.endsWith(".json")).sort();
  const bundles = new Map<string, unknown>();
  for (const name of bundleNames) {
    const raw = await readJson(join(fixturesDir, name), name, issues);
    if (raw !== undefined) bundles.set(name, raw);
  }

  const answerIndex = await readJson(join(publicDataDir, INDEX_FILE), INDEX_FILE, issues);
  const answerFiles = new Map<string, unknown>();
  if (Array.isArray(answerIndex)) {
    for (const entry of answerIndex as unknown[]) {
      const file = (entry as { file?: unknown } | null)?.file;
      // Only plain file names directly inside the data directory are read.
      if (typeof file !== "string" || file === "" || file !== basename(file) || answerFiles.has(file)) continue;
      const raw = await readJson(join(publicDataDir, file), file, issues);
      if (raw !== undefined) answerFiles.set(file, raw);
    }
  }

  if (answerIndex !== undefined) issues.push(...checkDataSet(bundles, answerIndex, answerFiles));

  if (issues.length > 0) {
    for (const issue of issues) console.error(`${issue.file}: ${issue.message}`);
    console.error(`prepare-data failed with ${issues.length} issue(s).`);
    process.exitCode = 1;
    return;
  }

  const outDir = join(publicDataDir, "bundles");
  await rm(outDir, { recursive: true, force: true });
  await mkdir(outDir, { recursive: true });
  for (const name of bundleNames) {
    await copyFile(join(fixturesDir, name), join(outDir, name));
    console.log(`copied ${join(outDir, name)}`);
  }
  await writeFile(join(outDir, INDEX_FILE), `${JSON.stringify(bundleNames, null, 2)}\n`, "utf8");
  console.log(`wrote ${join(outDir, INDEX_FILE)} (${bundleNames.length} bundles, ${answerFiles.size} answers)`);
}

const invokedDirectly =
  process.argv[1] !== undefined && import.meta.url === pathToFileURL(resolve(process.argv[1])).href;

if (invokedDirectly) {
  const here = dirname(fileURLToPath(import.meta.url));
  run({
    fixturesDir: resolve(here, "../../../fixtures/captured"),
    publicDataDir: resolve(here, "../public/data"),
  }).catch(() => {
    console.error("prepare-data crashed unexpectedly.");
    process.exitCode = 1;
  });
}
