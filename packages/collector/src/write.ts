import { writeFile } from "node:fs/promises";
import type { EvidenceBundle } from "@spectral/schema";

/** Thrown when the bundle file cannot be written. Carries the path and the OS-reported reason. */
export class BundleWriteError extends Error {
  readonly path: string;
  readonly reason: string;

  constructor(path: string, reason: string) {
    super(`Cannot write bundle to ${path}: ${reason}`);
    this.name = "BundleWriteError";
    this.path = path;
    this.reason = reason;
  }
}

/** Write the bundle as pretty-printed UTF-8 JSON with a trailing newline. */
export async function writeBundleFile(path: string, bundle: EvidenceBundle): Promise<void> {
  try {
    await writeFile(path, `${JSON.stringify(bundle, null, 2)}\n`, { encoding: "utf8" });
  } catch (e) {
    const reason = e instanceof Error ? e.message : String(e);
    throw new BundleWriteError(path, reason);
  }
}
