import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { SCHEMA_VERSION, parseBundle, verifyManifest } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { buildBundle } from "./assemble.js";
import { BundleWriteError, writeBundleFile } from "./write.js";

const TS = "2026-10-31T23:11:21Z";

function makeBundle() {
  return buildBundle({
    schemaVersion: SCHEMA_VERSION,
    bundleId: "bundle-1",
    collectedAt: TS,
    cluster: "kind-test",
    namespace: "crypt",
    pod: { name: "ghost-1", uid: "uid-1", node: "node-1", labels: {}, ownerReferences: [] },
    trigger: "container_terminated",
    rawEvidence: [
      {
        kind: "container_status",
        source: "pods/ghost-1 status.containerStatuses",
        capturedAt: TS,
        timing: "after_termination",
        content: '{"name":"app","restartCount":3}',
      },
    ],
    missingEvidence: [{ kind: "previous_logs", reason: "no previous container" }],
  }).bundle;
}

describe("writeBundleFile", () => {
  let dir: string;

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "collector-write-"));
  });

  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  it("writes UTF-8 JSON that re-reads as a valid, verified bundle", async () => {
    const bundle = makeBundle();
    const path = join(dir, "bundle.json");
    await writeBundleFile(path, bundle);

    const text = await readFile(path, "utf8");
    expect(text.endsWith("\n")).toBe(true);
    const parsed = parseBundle(JSON.parse(text));
    expect(parsed.success).toBe(true);
    if (!parsed.success) return;
    expect(parsed.data).toEqual(bundle);
    expect(verifyManifest(parsed.data)).toEqual({ ok: true });
  });

  it("reports the path and OS reason when the path is unwritable", async () => {
    const path = join(dir, "missing-dir", "bundle.json");
    let error: unknown;
    try {
      await writeBundleFile(path, makeBundle());
    } catch (e) {
      error = e;
    }
    expect(error).toBeInstanceOf(BundleWriteError);
    const err = error as BundleWriteError;
    expect(err.path).toBe(path);
    expect(err.reason).toContain("ENOENT");
    expect(err.message).toContain(path);
    expect(err.message).toContain(err.reason);
  });
});
