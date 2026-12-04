import { mkdtemp, readFile, rm } from "node:fs/promises";
import { tmpdir } from "node:os";
import { join } from "node:path";
import { afterEach, beforeEach, describe, expect, it } from "vitest";
import { parseBundle, verifyManifest, type EvidenceBundle } from "@spectral/schema";
import { CliUsageError, DEFAULT_LOG_TAIL, defaultOutputPath, main, parseCliArgs, USAGE } from "./cli.js";
import { ClusterUnreachableError, ContextNotFoundError, KubeApiError } from "./kubeClient.js";
import { buildEvent, buildPod, mockKubeClient } from "./test-helpers.js";

const REQUIRED = ["--context", "kind-test", "--namespace", "haunted", "--pod", "oom-ghost"];

function without(option: string): string[] {
  const i = REQUIRED.indexOf(option);
  return ["collect", ...REQUIRED.slice(0, i), ...REQUIRED.slice(i + 2)];
}

describe("parseCliArgs", () => {
  it("parses all options", () => {
    const opts = parseCliArgs([
      "collect", ...REQUIRED, "--deployment", "web", "--out", "x.json", "--log-tail", "50",
    ]);
    expect(opts).toEqual({
      context: "kind-test",
      namespace: "haunted",
      pod: "oom-ghost",
      deployment: "web",
      out: "x.json",
      logTail: 50,
    });
  });

  it("defaults log tail to 200", () => {
    expect(DEFAULT_LOG_TAIL).toBe(200);
    expect(parseCliArgs(["collect", ...REQUIRED]).logTail).toBe(200);
  });

  it.each(["--context", "--namespace", "--pod"])("names the missing required option %s", (option) => {
    const call = () => parseCliArgs(without(option));
    expect(call).toThrow(CliUsageError);
    expect(call).toThrow(`missing required option ${option}`);
  });

  it.each(["0", "-5", "abc", "1.5", "", "1e3"])("rejects --log-tail %j and states the range", (bad) => {
    const call = () => parseCliArgs(["collect", ...REQUIRED, `--log-tail=${bad}`]);
    expect(call).toThrow(CliUsageError);
    expect(call).toThrow(/--log-tail must be a positive integer/);
  });

  it("rejects an unknown option and prints usage", () => {
    const call = () => parseCliArgs(["collect", ...REQUIRED, "--bogus", "1"]);
    expect(call).toThrow(CliUsageError);
    expect(call).toThrow(/Usage: spectral collect/);
  });

  it("rejects an unknown subcommand and prints usage", () => {
    const call = () => parseCliArgs(["dig", ...REQUIRED]);
    expect(call).toThrow(/unknown subcommand "dig"/);
    expect(call).toThrow(/Usage: spectral collect/);
  });

  it("rejects a missing subcommand", () => {
    expect(() => parseCliArgs([...REQUIRED])).toThrow(/Usage: spectral collect/);
  });
});

describe("defaultOutputPath", () => {
  it("replaces colons in collectedAt with dashes", () => {
    expect(defaultOutputPath("oom-ghost", "2026-10-31T23:12:10Z")).toBe(
      "./bundle-oom-ghost-2026-10-31T23-12-10Z.json",
    );
  });
});

describe("main", () => {
  let dir: string;
  let stdout: string;
  let stderr: string;
  const io = () => ({
    stdout: (t: string) => void (stdout += t),
    stderr: (t: string) => void (stderr += t),
  });

  beforeEach(async () => {
    dir = await mkdtemp(join(tmpdir(), "spectral-cli-"));
    stdout = "";
    stderr = "";
  });
  afterEach(async () => {
    await rm(dir, { recursive: true, force: true });
  });

  const oomClient = () =>
    mockKubeClient({
      getPod: () => Promise.resolve(buildPod({ scenario: "oom-ghost", name: "oom-ghost" })),
      listEvents: () => Promise.resolve([buildEvent({ podName: "oom-ghost" })]),
      getPodLog: () => Promise.resolve("hog: allocating\n"),
    });

  it("writes a valid bundle and prints path and counts", async () => {
    const out = join(dir, "bundle.json");
    const code = await main(["collect", ...REQUIRED, "--out", out], {
      createClient: () => oomClient(),
      ...io(),
    });
    expect(code).toBe(0);
    expect(stderr).toBe("");

    const bundle = parseBundle(JSON.parse(await readFile(out, "utf8")));
    expect(bundle.success).toBe(true);
    if (!bundle.success) return;
    expect(verifyManifest(bundle.data).ok).toBe(true);
    expect(stdout).toContain(`Bundle written to ${out}`);
    expect(stdout).toContain(`evidence items: ${bundle.data.evidence.length}`);
    expect(stdout).toContain(`missing evidence: ${bundle.data.missingEvidence.length}`);
    expect(stdout).toMatch(/redactions: \d+/);
  });

  it("reports the redaction count", async () => {
    const client = mockKubeClient({
      getPod: () => Promise.resolve(buildPod({ scenario: "oom-ghost", name: "oom-ghost" })),
      getPodLog: () => Promise.resolve("connecting password=hunter2hunter2\n"),
    });
    const out = join(dir, "r.json");
    const code = await main(["collect", ...REQUIRED, "--out", out], { createClient: () => client, ...io() });
    expect(code).toBe(0);
    expect(stdout).toMatch(/redactions: [1-9]\d*/);
    expect(await readFile(out, "utf8")).not.toContain("hunter2hunter2");
  });

  it("uses the default output path when --out is absent", async () => {
    let written = "";
    const code = await main(["collect", ...REQUIRED], {
      createClient: () => oomClient(),
      writer: (path: string, _b: EvidenceBundle) => {
        written = path;
        return Promise.resolve();
      },
      ...io(),
    });
    expect(code).toBe(0);
    expect(written).toMatch(/^\.\/bundle-oom-ghost-\d{4}-\d{2}-\d{2}T\d{2}-\d{2}-\d{2}.*\.json$/);
    expect(written).not.toContain(":");
  });

  it("passes --log-tail through to the log request", async () => {
    const tails: number[] = [];
    const client = mockKubeClient({
      getPod: () => Promise.resolve(buildPod({ scenario: "oom-ghost", name: "oom-ghost" })),
      getPodLog: (_ns, _pod, _c, o) => {
        tails.push(o.tailLines);
        return Promise.resolve("line\n");
      },
    });
    await main(["collect", ...REQUIRED, "--log-tail", "7", "--out", join(dir, "t.json")], {
      createClient: () => client,
      ...io(),
    });
    expect(tails.length).toBeGreaterThan(0);
    expect(new Set(tails)).toEqual(new Set([7]));
  });

  it("returns 2 for a usage error without creating a client", async () => {
    let created = false;
    const code = await main(without("--pod"), {
      createClient: () => {
        created = true;
        return oomClient();
      },
      ...io(),
    });
    expect(code).toBe(2);
    expect(created).toBe(false);
    expect(stderr).toContain("missing required option --pod");
    expect(stdout).toBe("");
  });

  it("returns 1 and names the context when it is not found", async () => {
    const code = await main(["collect", ...REQUIRED], {
      createClient: (c) => {
        throw new ContextNotFoundError(c);
      },
      ...io(),
    });
    expect(code).toBe(1);
    expect(stderr).toContain('kubeconfig context "kind-test" was not found');
  });

  it("returns 1 and names the failed step when the pod read fails", async () => {
    const client = mockKubeClient({ getPod: () => Promise.reject(new KubeApiError("boom", 500)) });
    const out = join(dir, "none.json");
    const code = await main(["collect", ...REQUIRED, "--out", out], { createClient: () => client, ...io() });
    expect(code).toBe(1);
    expect(stderr).toContain('step "read pod" failed');
    await expect(readFile(out, "utf8")).rejects.toThrow();
  });

  it("returns 1 when the cluster is unreachable", async () => {
    const client = mockKubeClient({
      getPod: () => Promise.reject(new ClusterUnreachableError("connection refused")),
    });
    const code = await main(["collect", ...REQUIRED], { createClient: () => client, ...io() });
    expect(code).toBe(1);
    expect(stderr).toContain("connection refused");
  });

  it("returns 1 when the writer fails", async () => {
    const code = await main(["collect", ...REQUIRED, "--out", join(dir, "w.json")], {
      createClient: () => oomClient(),
      writer: () => Promise.reject(new Error("disk full")),
      ...io(),
    });
    expect(code).toBe(1);
    expect(stderr).toContain("disk full");
    expect(stdout).toBe("");
  });
});

describe("main help", () => {
  const run = async (argv: string[]) => {
    let stdout = "";
    let stderr = "";
    let clientCreated = false;
    const code = await main(argv, {
      createClient: () => {
        clientCreated = true;
        throw new Error("help must not touch the cluster");
      },
      stdout: (t) => void (stdout += t),
      stderr: (t) => void (stderr += t),
    });
    return { code, stdout, stderr, clientCreated };
  };

  for (const flag of ["--help", "-h", "help"]) {
    it(`prints USAGE to stdout and exits 0 for ${flag} alone`, async () => {
      const r = await run([flag]);
      expect(r).toEqual({ code: 0, stdout: USAGE, stderr: "", clientCreated: false });
    });
  }

  it("prints USAGE for help as the first argument, before other options", async () => {
    const r = await run(["help", "collect", ...REQUIRED]);
    expect(r).toEqual({ code: 0, stdout: USAGE, stderr: "", clientCreated: false });
  });

  it("parses --pod help as the pod name and prints no help", async () => {
    const argv = ["collect", "--context", "c", "--namespace", "n", "--pod", "help"];
    expect(parseCliArgs(argv)).toEqual({ context: "c", namespace: "n", pod: "help", logTail: DEFAULT_LOG_TAIL });
    const r = await run(argv);
    expect(r.clientCreated).toBe(true);
    expect(r.code).toBe(1);
    expect(r.stdout).toBe("");
    expect(r.stderr).not.toContain("Usage:");
  });

  for (const flag of ["--help", "-h"]) {
    it(`prints USAGE for ${flag} anywhere in argv, even with other options`, async () => {
      for (const argv of [
        ["collect", flag],
        ["collect", ...REQUIRED, flag],
        [flag, "collect", "--context", "kind-test"],
        ["--bogus", flag],
      ]) {
        const r = await run(argv);
        expect(r).toEqual({ code: 0, stdout: USAGE, stderr: "", clientCreated: false });
      }
    });
  }
});
