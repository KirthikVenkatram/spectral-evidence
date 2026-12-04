import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBundle, type AnswerIndex, type EvidenceBundle, type PrecomputedAnswer } from "@spectral/schema";
import type { DataLoader } from "../data/loader.js";

const root = join(dirname(fileURLToPath(import.meta.url)), "../../../..");
const CAPTURED = join(root, "fixtures/captured");
const PUBLIC_DATA = join(root, "apps/morgue/public/data");

/** The synthetic captured bundles, parsed. Test helper only. */
export function capturedBundles(): EvidenceBundle[] {
  return readdirSync(CAPTURED)
    .filter((f) => f.endsWith(".json"))
    .sort()
    .map((f) => {
      const result = parseBundle(JSON.parse(readFileSync(join(CAPTURED, f), "utf8")));
      if (!result.success) throw new Error(`fixture ${f} is invalid`);
      return result.data;
    });
}

export function bundleByPod(prefix: string, bundles: EvidenceBundle[] = capturedBundles()): EvidenceBundle {
  const found = bundles.find((b) => b.pod.name.startsWith(prefix));
  if (!found) throw new Error(`no fixture with pod ${prefix}`);
  return found;
}

/** The pre-computed answer index and files shipped in `public/data`. */
export function publicAnswerIndex(): AnswerIndex {
  return JSON.parse(readFileSync(join(PUBLIC_DATA, "index.json"), "utf8")) as AnswerIndex;
}

export function publicAnswer(file: string): PrecomputedAnswer {
  return JSON.parse(readFileSync(join(PUBLIC_DATA, file), "utf8")) as PrecomputedAnswer;
}

/** A loader over the real public data, so tests use the same files the app ships. */
export function publicLoader(bundles: EvidenceBundle[] = capturedBundles()): DataLoader {
  return {
    loadBundles: async () => ({ bundles, rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: publicAnswerIndex() }),
    loadAnswer: async (file) => ({ ok: true, value: publicAnswer(file) }),
  };
}
