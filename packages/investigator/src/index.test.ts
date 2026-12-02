import { readdirSync, readFileSync, statSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import * as api from "./index.js";

// The command modules are replaced so `main` never reads a real .env or touches the network.
const investigateRun = vi.hoisted(() => vi.fn(async (_args: readonly string[], _deps: unknown) => 11));
const precomputeRun = vi.hoisted(() => vi.fn(async (_args: readonly string[], _deps: unknown) => 22));
vi.mock("./cli/investigateCommand.js", () => ({ run: investigateRun }));
vi.mock("./cli/precomputeCommand.js", () => ({ run: precomputeRun }));

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const PACKAGE_DIR = dirname(SRC_DIR);

afterEach(() => {
  vi.restoreAllMocks();
  investigateRun.mockClear();
  precomputeRun.mockClear();
});

describe("public API exports (Requirements 13.1, 13.9)", () => {
  it("exports the functions", () => {
    for (const name of [
      "investigate",
      "loadLlmConfig",
      "createProviderClient",
      "buildPrompt",
      "redactEvidence",
      "parseModelOutput",
      "validateAttempt",
      "computeLevelCap",
      "applyLevelCap",
      "main",
    ] as const) {
      expect(typeof api[name], name).toBe("function");
    }
  });

  it("exports the schemas", () => {
    for (const name of [
      "Provenance",
      "InvestigationResult",
      "PrecomputedAnswer",
      "AnswerIndexEntry",
      "AnswerIndex",
      "QuestionsManifestEntry",
      "QuestionsManifest",
    ] as const) {
      expect(typeof api[name].safeParse, name).toBe("function");
    }
  });
});

describe("main", () => {
  it("dispatches investigate with the remaining arguments", async () => {
    const code = await api.main(["investigate", "--bundle", "b.json"]);
    expect(code).toBe(11);
    expect(investigateRun).toHaveBeenCalledTimes(1);
    expect(investigateRun.mock.calls[0]?.[0]).toEqual(["--bundle", "b.json"]);
    expect(precomputeRun).not.toHaveBeenCalled();
  });

  it("dispatches precompute with the remaining arguments", async () => {
    const code = await api.main(["precompute", "--out", "dir"]);
    expect(code).toBe(22);
    expect(precomputeRun).toHaveBeenCalledTimes(1);
    expect(precomputeRun.mock.calls[0]?.[0]).toEqual(["--out", "dir"]);
    expect(investigateRun).not.toHaveBeenCalled();
  });

  it.each([
    ["missing", [], /Missing command/],
    ["unknown", ["frobnicate"], /Unknown command: frobnicate/],
  ] as const)("returns non-zero with usage on stderr for a %s command", async (_label, argv, problem) => {
    const written: string[] = [];
    vi.spyOn(process.stderr, "write").mockImplementation(((chunk: string | Uint8Array) => {
      written.push(String(chunk));
      return true;
    }) as typeof process.stderr.write);
    const code = await api.main([...argv]);
    const stderr = written.join("");
    expect(code).not.toBe(0);
    expect(stderr).toMatch(problem);
    expect(stderr).toContain("Usage:");
    expect(stderr).toContain("investigate");
    expect(stderr).toContain("precompute");
    expect(investigateRun).not.toHaveBeenCalled();
    expect(precomputeRun).not.toHaveBeenCalled();
  });
});

describe("no Lambda, Bedrock or HTTP server dependency (Requirements 16.3, 16.6)", () => {
  const FORBIDDEN =
    /^(node:)?https?$|^node:http2$|^(express|fastify|koa|hono|restify|@hapi\/hapi|@nestjs\/.*|serverless.*|aws-lambda|@types\/aws-lambda|aws-sdk|@aws-sdk\/.*|@aws-lambda-powertools\/.*|@vendia\/.*|@codegenie\/.*)$/;

  function sourceFiles(dir: string): string[] {
    return readdirSync(dir).flatMap((entry) => {
      const full = join(dir, entry);
      if (statSync(full).isDirectory()) return sourceFiles(full);
      return full.endsWith(".ts") && !full.endsWith(".test.ts") ? [full] : [];
    });
  }

  function specifiers(text: string): string[] {
    const found: string[] = [];
    const pattern = /(?:\bfrom\s*|\bimport\s*\(\s*|\bimport\s+|\brequire\s*\(\s*)["']([^"']+)["']/g;
    for (let match = pattern.exec(text); match; match = pattern.exec(text)) found.push(match[1] as string);
    return found;
  }

  it("scans a non-empty set of source files", () => {
    expect(sourceFiles(SRC_DIR).length).toBeGreaterThan(5);
  });

  it("no source module imports a forbidden dependency", () => {
    const offenders = sourceFiles(SRC_DIR).flatMap((file) =>
      specifiers(readFileSync(file, "utf8"))
        .filter((spec) => FORBIDDEN.test(spec))
        .map((spec) => `${file}: ${spec}`),
    );
    expect(offenders).toEqual([]);
  });

  it("package.json declares no forbidden dependency", () => {
    const pkg = JSON.parse(readFileSync(join(PACKAGE_DIR, "package.json"), "utf8")) as Record<string, unknown>;
    const names = ["dependencies", "devDependencies", "peerDependencies", "optionalDependencies"].flatMap((key) =>
      Object.keys((pkg[key] as Record<string, string> | undefined) ?? {}),
    );
    expect(names.length).toBeGreaterThan(0);
    expect(names.filter((name) => FORBIDDEN.test(name))).toEqual([]);
  });

  it("the scanner flags forbidden specifiers", () => {
    expect(specifiers('import x from "node:http";\nconst y = await import("@aws-sdk/client-bedrock-runtime");').filter((s) => FORBIDDEN.test(s))).toEqual([
      "node:http",
      "@aws-sdk/client-bedrock-runtime",
    ]);
  });
});
