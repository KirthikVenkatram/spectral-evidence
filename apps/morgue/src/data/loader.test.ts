import { AnswerIndex, PrecomputedAnswer } from "@spectral/schema";
import { validBundleArb } from "@spectral/schema/testing";
import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { createDataLoader, type FetchLike } from "./loader";

const BASE = "/spectral-evidence/";

type Files = Record<string, string | Response | Error>;

function fakeFetch(files: Files): { fetch: FetchLike; calls: string[] } {
  const calls: string[] = [];
  const fetch: FetchLike = async (url) => {
    const path = url.slice(BASE.length);
    calls.push(path);
    const entry = files[path];
    if (entry === undefined) return new Response("not found", { status: 404 });
    if (entry instanceof Error) throw entry;
    if (entry instanceof Response) return entry.clone();
    return new Response(entry, { status: 200 });
  };
  return { fetch, calls };
}

/** A generated valid bundle that has at least one evidence item (and so one manifest entry). */
function sampleBundle() {
  const bundles = fc.sample(validBundleArb(), { numRuns: 50, seed: 42 });
  const bundle = bundles.find((b) => b.manifest.entries.length > 0) ?? bundles[0]!;
  return JSON.parse(JSON.stringify(bundle)) as Record<string, any>;
}

function sampleAnswer(): PrecomputedAnswer {
  return {
    bundleId: "bundle-1",
    question: "Why did the pod die?",
    removedEvidenceId: null,
    answer: {
      question: "Why did the pod die?",
      verdict: "UNKNOWN",
      claims: [],
      cannotEstablish: ["Cause could not be established."],
      silent: true,
    },
    provenance: {
      model: "test-model",
      providerHost: "llm.example.test",
      timestamp: "2026-01-01T00:00:00.000Z",
      attempts: 1,
      levelCapChanged: false,
      promptTrimmed: false,
      trimmedEvidenceIds: [],
      failureReasons: [],
      quotesSnapped: 0,
    },
  } as PrecomputedAnswer;
}

const ANSWER_FILE = "answers/a.json";
const ANSWER_PATH = `data/${ANSWER_FILE}`;

describe("Data Loader bundles", () => {
  it("loads a valid bundle", async () => {
    const bundle = sampleBundle();
    const { fetch } = fakeFetch({
      "data/bundles/index.json": JSON.stringify(["b.json"]),
      "data/bundles/b.json": JSON.stringify(bundle),
    });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.rejected).toEqual([]);
    expect(result.bundles).toHaveLength(1);
    expect(result.bundles[0]).toEqual(bundle);
  });

  it("rejects a bundle whose manifest hash does not match, naming the file", async () => {
    const bundle = sampleBundle();
    expect(bundle.manifest.entries.length).toBeGreaterThan(0);
    const entry = bundle.manifest.entries[0];
    entry.sha256 = (entry.sha256 as string).startsWith("0") ? "1".repeat(64) : "0".repeat(64);
    const { fetch } = fakeFetch({
      "data/bundles/index.json": JSON.stringify(["bad.json"]),
      "data/bundles/bad.json": JSON.stringify(bundle),
    });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.bundles).toEqual([]);
    expect(result.rejected).toHaveLength(1);
    expect(result.rejected[0]).toMatchObject({ file: "data/bundles/bad.json", kind: "validation" });
    expect(result.rejected[0]!.issues[0]).toContain(entry.evidenceId);
  });

  it("rejects a bundle that fails parseBundle, naming the file and issues", async () => {
    const bundle = sampleBundle();
    delete bundle.manifest;
    const { fetch } = fakeFetch({
      "data/bundles/index.json": JSON.stringify(["bad.json"]),
      "data/bundles/bad.json": JSON.stringify(bundle),
    });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.bundles).toEqual([]);
    expect(result.rejected[0]).toMatchObject({ file: "data/bundles/bad.json", kind: "validation" });
    expect(result.rejected[0]!.issues.length).toBeGreaterThan(0);
  });

  it("does not throw on a rejected bundle and still returns the valid ones", async () => {
    const good = sampleBundle();
    const { fetch } = fakeFetch({
      "data/bundles/index.json": JSON.stringify(["good.json", "bad.json", "missing.json", "broken.json"]),
      "data/bundles/good.json": JSON.stringify(good),
      "data/bundles/bad.json": JSON.stringify({ nope: true }),
      "data/bundles/broken.json": "{not json",
    });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.bundles).toEqual([good]);
    expect(result.rejected.map((r) => r.file).sort()).toEqual([
      "data/bundles/bad.json",
      "data/bundles/broken.json",
      "data/bundles/missing.json",
    ]);
  });

  it("reports a bundle index that is not an array of names", async () => {
    const { fetch } = fakeFetch({ "data/bundles/index.json": JSON.stringify({ a: 1 }) });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.bundles).toEqual([]);
    expect(result.rejected).toEqual([
      { file: "data/bundles/index.json", issues: ["expected an array of bundle file names"], kind: "validation" },
    ]);
  });

  it("reports a rejected fetch as a fetch failure naming the file", async () => {
    const { fetch } = fakeFetch({
      "data/bundles/index.json": JSON.stringify(["b.json"]),
      "data/bundles/b.json": new Error("network down"),
    });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.rejected).toEqual([
      { file: "data/bundles/b.json", issues: ["fetch failed: network down"], kind: "fetch" },
    ]);
  });

  it("reports a non-2xx bundle index as a fetch failure", async () => {
    const { fetch } = fakeFetch({ "data/bundles/index.json": new Response("boom", { status: 500 }) });
    const result = await createDataLoader(fetch, BASE).loadBundles();
    expect(result.bundles).toEqual([]);
    expect(result.rejected).toEqual([
      { file: "data/bundles/index.json", issues: ["fetch failed: HTTP 500"], kind: "fetch" },
    ]);
  });
});

describe("Data Loader answer index", () => {
  it("loads a valid index", async () => {
    const index: AnswerIndex = [
      {
        file: ANSWER_FILE,
        bundleId: "bundle-1",
        question: "Why?",
        removedEvidenceId: null,
        verdict: "UNKNOWN",
        silent: true,
      },
    ];
    const { fetch } = fakeFetch({ "data/index.json": JSON.stringify(index) });
    const result = await createDataLoader(fetch, BASE).loadAnswerIndex();
    expect(result).toEqual({ ok: true, value: index });
  });

  it("returns an error naming the file and issues for an invalid index", async () => {
    const { fetch } = fakeFetch({ "data/index.json": JSON.stringify([{ file: "" }]) });
    const result = await createDataLoader(fetch, BASE).loadAnswerIndex();
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.file).toBe("data/index.json");
      expect(result.issues.length).toBeGreaterThan(0);
    }
  });

  it("returns a fetch error for a non-2xx index", async () => {
    const { fetch } = fakeFetch({});
    const result = await createDataLoader(fetch, BASE).loadAnswerIndex();
    expect(result).toEqual({ ok: false, file: "data/index.json", issues: ["fetch failed: HTTP 404"] });
  });
});

describe("Data Loader answers", () => {
  it("loads a valid answer", async () => {
    const answer = sampleAnswer();
    const { fetch } = fakeFetch({ [ANSWER_PATH]: JSON.stringify(answer) });
    const result = await createDataLoader(fetch, BASE).loadAnswer(ANSWER_FILE);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.value.bundleId).toBe("bundle-1");
  });

  it("returns an error naming the file and issues for an invalid answer", async () => {
    const { fetch } = fakeFetch({ [ANSWER_PATH]: JSON.stringify({ ...sampleAnswer(), bundleId: "" }) });
    const result = await createDataLoader(fetch, BASE).loadAnswer(ANSWER_FILE);
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.file).toBe(ANSWER_PATH);
      expect(result.issues.join(" ")).toContain("bundleId");
    }
  });

  it("returns a fetch error when the fetch rejects", async () => {
    const { fetch } = fakeFetch({ [ANSWER_PATH]: new Error("offline") });
    const result = await createDataLoader(fetch, BASE).loadAnswer(ANSWER_FILE);
    expect(result).toEqual({ ok: false, file: ANSWER_PATH, issues: ["fetch failed: offline"] });
  });

  it("returns a fetch error for a non-2xx response", async () => {
    const { fetch } = fakeFetch({ [ANSWER_PATH]: new Response("err", { status: 503 }) });
    const result = await createDataLoader(fetch, BASE).loadAnswer(ANSWER_FILE);
    expect(result).toEqual({ ok: false, file: ANSWER_PATH, issues: ["fetch failed: HTTP 503"] });
  });

  it("caches a validated answer so the second load does not fetch", async () => {
    const { fetch, calls } = fakeFetch({ [ANSWER_PATH]: JSON.stringify(sampleAnswer()) });
    const loader = createDataLoader(fetch, BASE);
    const first = await loader.loadAnswer(ANSWER_FILE);
    const second = await loader.loadAnswer(ANSWER_FILE);
    expect(calls).toEqual([ANSWER_PATH]);
    expect(second).toEqual(first);
  });

  it("shares one request between concurrent loads", async () => {
    const { fetch, calls } = fakeFetch({ [ANSWER_PATH]: JSON.stringify(sampleAnswer()) });
    const loader = createDataLoader(fetch, BASE);
    await Promise.all([loader.loadAnswer(ANSWER_FILE), loader.loadAnswer(ANSWER_FILE)]);
    expect(calls).toHaveLength(1);
  });

  it("does not cache failures, so a retry fetches again", async () => {
    const files: Files = { [ANSWER_PATH]: new Response("err", { status: 500 }) };
    const { fetch, calls } = fakeFetch(files);
    const loader = createDataLoader(fetch, BASE);
    expect((await loader.loadAnswer(ANSWER_FILE)).ok).toBe(false);
    files[ANSWER_PATH] = JSON.stringify(sampleAnswer());
    expect((await loader.loadAnswer(ANSWER_FILE)).ok).toBe(true);
    expect(calls).toHaveLength(2);
  });
});
