import {
  AnswerIndex,
  PrecomputedAnswer,
  parseBundle,
  verifyManifest,
  type EvidenceBundle,
} from "@spectral/schema";

export type FetchLike = (url: string) => Promise<Response>;

export type LoadResult<T> = { ok: true; value: T } | { ok: false; file: string; issues: string[] };

export interface RejectedFile {
  file: string;
  issues: string[];
  /** "fetch" when the file could not be retrieved, "validation" when it was retrieved but invalid. */
  kind: "fetch" | "validation";
}

export interface LoadedBundles {
  bundles: EvidenceBundle[];
  rejected: RejectedFile[];
}

export interface DataLoader {
  loadBundles(): Promise<LoadedBundles>;
  loadAnswerIndex(): Promise<LoadResult<AnswerIndex>>;
  /** `file` is the `file` field of an Answer_Index entry, relative to `data/`. Cached per session. */
  loadAnswer(file: string): Promise<LoadResult<PrecomputedAnswer>>;
}

const BUNDLE_INDEX_FILE = "data/bundles/index.json";
const ANSWER_INDEX_FILE = "data/index.json";

/** Join a Vite base path and a relative data path with exactly one slash between them. */
export function resolveDataUrl(basePath: string, path: string): string {
  return `${basePath.replace(/\/+$/, "")}/${path.replace(/^\/+/, "")}`;
}

type Fetched = { ok: true; json: unknown } | { ok: false; issue: string };

async function fetchJson(fetchImpl: FetchLike, url: string): Promise<Fetched> {
  let response: Response;
  try {
    response = await fetchImpl(url);
  } catch (error) {
    return { ok: false, issue: `fetch failed: ${error instanceof Error ? error.message : "network error"}` };
  }
  if (!response.ok) {
    return { ok: false, issue: `fetch failed: HTTP ${response.status}` };
  }
  try {
    return { ok: true, json: await response.json() };
  } catch {
    return { ok: false, issue: "response is not valid JSON" };
  }
}

function zodIssues(error: { issues: { path: PropertyKey[]; message: string }[] }): string[] {
  return error.issues.map((i) => (i.path.length > 0 ? `${i.path.map(String).join(".")}: ${i.message}` : i.message));
}

export function createDataLoader(fetchImpl: FetchLike, basePath: string): DataLoader {
  const answerCache = new Map<string, PrecomputedAnswer>();
  const inFlight = new Map<string, Promise<LoadResult<PrecomputedAnswer>>>();

  async function loadOneBundle(name: string): Promise<{ bundle: EvidenceBundle } | { rejected: RejectedFile }> {
    const file = `data/bundles/${name}`;
    const fetched = await fetchJson(fetchImpl, resolveDataUrl(basePath, file));
    if (!fetched.ok) return { rejected: { file, issues: [fetched.issue], kind: "fetch" } };

    const parsed = parseBundle(fetched.json);
    if (!parsed.success) {
      return {
        rejected: {
          file,
          kind: "validation",
          issues: parsed.issues.map((i) => (i.path ? `${i.path}: ${i.message}` : i.message)),
        },
      };
    }
    const verified = verifyManifest(parsed.data);
    if (!verified.ok) {
      return {
        rejected: {
          file,
          kind: "validation",
          issues: verified.mismatches.map((m) => `manifest ${m.reason}: ${m.evidenceId}`),
        },
      };
    }
    return { bundle: parsed.data };
  }

  async function loadBundles(): Promise<LoadedBundles> {
    const indexFetched = await fetchJson(fetchImpl, resolveDataUrl(basePath, BUNDLE_INDEX_FILE));
    if (!indexFetched.ok) {
      return { bundles: [], rejected: [{ file: BUNDLE_INDEX_FILE, issues: [indexFetched.issue], kind: "fetch" }] };
    }
    const names = indexFetched.json;
    if (!Array.isArray(names) || !names.every((n): n is string => typeof n === "string" && n.length > 0)) {
      return {
        bundles: [],
        rejected: [{ file: BUNDLE_INDEX_FILE, issues: ["expected an array of bundle file names"], kind: "validation" }],
      };
    }

    const results = await Promise.all(names.map((name) => loadOneBundle(name)));
    const bundles: EvidenceBundle[] = [];
    const rejected: RejectedFile[] = [];
    for (const r of results) {
      if ("bundle" in r) bundles.push(r.bundle);
      else rejected.push(r.rejected);
    }
    return { bundles, rejected };
  }

  async function loadAnswerIndex(): Promise<LoadResult<AnswerIndex>> {
    const fetched = await fetchJson(fetchImpl, resolveDataUrl(basePath, ANSWER_INDEX_FILE));
    if (!fetched.ok) return { ok: false, file: ANSWER_INDEX_FILE, issues: [fetched.issue] };
    const parsed = AnswerIndex.safeParse(fetched.json);
    if (!parsed.success) return { ok: false, file: ANSWER_INDEX_FILE, issues: zodIssues(parsed.error) };
    return { ok: true, value: parsed.data };
  }

  async function fetchAnswer(file: string): Promise<LoadResult<PrecomputedAnswer>> {
    const path = `data/${file}`;
    const fetched = await fetchJson(fetchImpl, resolveDataUrl(basePath, path));
    if (!fetched.ok) return { ok: false, file: path, issues: [fetched.issue] };
    const parsed = PrecomputedAnswer.safeParse(fetched.json);
    if (!parsed.success) return { ok: false, file: path, issues: zodIssues(parsed.error) };
    answerCache.set(file, parsed.data);
    return { ok: true, value: parsed.data };
  }

  function loadAnswer(file: string): Promise<LoadResult<PrecomputedAnswer>> {
    const cached = answerCache.get(file);
    if (cached) return Promise.resolve({ ok: true, value: cached });
    const pending = inFlight.get(file);
    if (pending) return pending;
    // Failures are not cached, so "Try again" repeats the fetch.
    const request = fetchAnswer(file).finally(() => inFlight.delete(file));
    inFlight.set(file, request);
    return request;
  }

  return { loadBundles, loadAnswerIndex, loadAnswer };
}
