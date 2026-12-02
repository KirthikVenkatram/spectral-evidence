import { existsSync, readFileSync } from "node:fs";
import { basename, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { parseBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { QuestionsManifest, QuestionsManifestEntry } from "./manifest.js";

const repoRoot = fileURLToPath(new URL("../../../../", import.meta.url));
const manifestPath = resolve(repoRoot, "demo/questions.json");

const FIVE = ["grimstone-payments-worker", "grimstone-deleted-pod", "probe-ghost", "image-ghost", "oom-ghost"];
const REQUIRED_QUESTION = "Was release v2.4.0 responsible?";

function loadManifest(): QuestionsManifest {
  const parsed = QuestionsManifest.safeParse(JSON.parse(readFileSync(manifestPath, "utf8")));
  if (!parsed.success) throw new Error(`demo/questions.json failed to parse: ${parsed.error.message}`);
  return parsed.data;
}

describe("demo/questions.json", () => {
  it("parses with the QuestionsManifest schema (15.1)", () => {
    expect(() => loadManifest()).not.toThrow();
  });

  it("lists bundle files that exist and pass parseBundle (15.5)", () => {
    for (const entry of loadManifest().bundles) {
      const file = resolve(repoRoot, entry.bundle);
      expect(existsSync(file), entry.bundle).toBe(true);
      const result = parseBundle(JSON.parse(readFileSync(file, "utf8")));
      expect(result.success, entry.bundle).toBe(true);
    }
  });

  it("lists all five fixture bundles exactly once (15.2)", () => {
    const names = loadManifest().bundles.map((b) => basename(b.bundle, ".json"));
    expect([...names].sort()).toEqual([...FIVE].sort());
  });

  it("gives each bundle one or two questions (15.3)", () => {
    for (const entry of loadManifest().bundles) {
      expect(entry.questions.length, entry.bundle).toBeGreaterThanOrEqual(1);
      expect(entry.questions.length, entry.bundle).toBeLessThanOrEqual(2);
    }
  });

  it("asks the release question for both Grimstone bundles (15.4)", () => {
    const byName = new Map(loadManifest().bundles.map((b) => [basename(b.bundle, ".json"), b.questions]));
    expect(byName.get("grimstone-payments-worker")).toContain(REQUIRED_QUESTION);
    expect(byName.get("grimstone-deleted-pod")).toContain(REQUIRED_QUESTION);
  });
});

describe("QuestionsManifest schema rejection (15.1)", () => {
  it("rejects an empty bundle list", () => {
    expect(QuestionsManifest.safeParse({ bundles: [] }).success).toBe(false);
  });

  it("rejects an entry with an empty question list", () => {
    expect(QuestionsManifestEntry.safeParse({ bundle: "a.json", questions: [] }).success).toBe(false);
  });

  it("rejects an empty question string", () => {
    expect(QuestionsManifestEntry.safeParse({ bundle: "a.json", questions: [""] }).success).toBe(false);
  });

  it("rejects an empty bundle path", () => {
    expect(QuestionsManifestEntry.safeParse({ bundle: "", questions: ["q?"] }).success).toBe(false);
  });

  it("accepts a valid entry", () => {
    expect(QuestionsManifest.safeParse({ bundles: [{ bundle: "a.json", questions: ["q?"] }] }).success).toBe(true);
  });
});
