// Gated end-to-end test. Skipped unless SPECTRAL_E2E=1, so the default run stays offline.
//
// Requires the kind cluster `kind-spectral-evidence` after `demo/grimstone/incident.sh` has run.
// The incident deletes the crash-looping payments-worker pod in `tenant-ravenbank`. Its name is
// generated, so it is configurable:
//   SPECTRAL_E2E_NAMESPACE  default "tenant-ravenbank"
//   SPECTRAL_E2E_POD        default "payments-worker" (absent pod => deleted-pod mode)
//   SPECTRAL_E2E_DEPLOYMENT default "payments-worker" (rollout evidence for a deleted pod)
import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { parseBundle, verifyManifest } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { main } from "./cli.js";

describe.skipIf(process.env.SPECTRAL_E2E !== "1")("collector e2e (kind-spectral-evidence)", () => {
  it("collects the grimstone incident into a valid bundle", async () => {
    const dir = await mkdtemp(join(tmpdir(), "spectral-e2e-"));
    const outPath = join(dir, "bundle.json");
    const errors: string[] = [];
    try {
      const code = await main(
        [
          "collect",
          "--context",
          "kind-spectral-evidence",
          "--namespace",
          process.env.SPECTRAL_E2E_NAMESPACE ?? "tenant-ravenbank",
          "--pod",
          process.env.SPECTRAL_E2E_POD ?? "payments-worker",
          "--deployment",
          process.env.SPECTRAL_E2E_DEPLOYMENT ?? "payments-worker",
          "--out",
          outPath,
        ],
        { stdout: () => {}, stderr: (t) => void errors.push(t) },
      );
      expect(code, errors.join("")).toBe(0);

      const parsed = parseBundle(JSON.parse(await readFile(outPath, "utf8")));
      expect(parsed.success).toBe(true);
      if (!parsed.success) return;
      expect(verifyManifest(parsed.data)).toEqual({ ok: true });
    } finally {
      await rm(dir, { recursive: true, force: true });
    }
  }, 60_000);
});
