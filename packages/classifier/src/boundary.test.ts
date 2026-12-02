// Lint-style checks that keep the classifier pure (Requirements 2.1, 2.2, 2.3, 2.5, 2.6, 19.7).
// Files are discovered at test time, so rule files added later are covered automatically.
import { readdirSync, readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const SRC_DIR = dirname(fileURLToPath(import.meta.url));
const ALLOWED_PACKAGES = ["@spectral/schema", "zod"];
const FORBIDDEN_GLOBALS = ["fetch", "XMLHttpRequest", "WebSocket", "process", "Buffer"];

/** Test code and test-only helpers (e.g. test-arbitraries.ts) may use Node and fast-check (19.7). */
function isTestFile(name: string): boolean {
  return (
    name.endsWith(".test.ts") ||
    name.endsWith(".property.test.ts") ||
    /^test-[\w-]+\.ts$/.test(name) ||
    /(?:^|[-.])arbitraries\.ts$/.test(name)
  );
}

function listSourceFiles(dir: string): string[] {
  const out: string[] = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...listSourceFiles(full));
    else if (entry.name.endsWith(".ts") && !isTestFile(entry.name)) out.push(full);
  }
  return out;
}

function stripComments(text: string): string {
  return text.replace(/\/\*[\s\S]*?\*\//g, "").replace(/(^|[^:"'`\\])\/\/.*$/gm, "$1");
}

/** Blank out string and template literal contents so words inside text are not read as identifiers. */
function stripStrings(text: string): string {
  return text
    .replace(/"(?:[^"\\\n]|\\.)*"/g, '""')
    .replace(/'(?:[^'\\\n]|\\.)*'/g, "''")
    .replace(/`(?:[^`\\]|\\[\s\S])*`/g, "``");
}

/** Every module specifier loaded by static import/export-from, side-effect import, import(), or require(). */
export function moduleSpecifiers(code: string): string[] {
  const patterns = [
    /\bfrom\s*["']([^"']+)["']/g,
    /\bimport\s*["']([^"']+)["']/g,
    /\bimport\s*\(\s*["']([^"']+)["']\s*\)/g,
    /\brequire\s*\(\s*["']([^"']+)["']\s*\)/g,
  ];
  const found: string[] = [];
  for (const p of patterns) for (const m of code.matchAll(p)) found.push(m[1] as string);
  return found;
}

function isAllowedSpecifier(spec: string): boolean {
  if (spec.startsWith("./") || spec.startsWith("../")) return true;
  return ALLOWED_PACKAGES.some((pkg) => spec === pkg || spec.startsWith(`${pkg}/`));
}

/** Any specifier that is not @spectral/schema, zod or relative (this includes node: and Node built-ins). */
export function forbiddenImports(code: string): string[] {
  return moduleSpecifiers(stripComments(code)).filter((s) => !isAllowedSpecifier(s));
}

/** Free references to forbidden globals (property accesses such as `x.process` are ignored). */
export function forbiddenGlobals(code: string): string[] {
  const text = stripStrings(stripComments(code));
  return FORBIDDEN_GLOBALS.filter((g) => new RegExp(`(?<![.\\w$])${g}(?![\\w$])`).test(text));
}

export function violations(code: string): string[] {
  return [
    ...forbiddenImports(code).map((s) => `import of "${s}"`),
    ...forbiddenGlobals(code).map((g) => `reference to ${g}`),
  ];
}

const sources = listSourceFiles(SRC_DIR).map((file) => ({
  name: file.slice(SRC_DIR.length + 1),
  code: readFileSync(file, "utf8"),
}));

describe("Classifier boundary: rule detectors", () => {
  it("reports a violation for a sample source importing node:fs (2.6)", () => {
    const sample = `import { readFileSync } from "node:fs";\nexport const x = readFileSync("a");`;
    expect(forbiddenImports(sample)).toEqual(["node:fs"]);
    expect(violations(sample).length).toBeGreaterThan(0);
  });

  it("flags bare Node built-ins and third-party packages in every import form", () => {
    expect(forbiddenImports(`import fs from "fs";`)).toEqual(["fs"]);
    expect(forbiddenImports(`import "node:path";`)).toEqual(["node:path"]);
    expect(forbiddenImports(`export * from "path";`)).toEqual(["path"]);
    expect(forbiddenImports(`const fs = require("node:fs");`)).toEqual(["node:fs"]);
    expect(forbiddenImports(`const m = await import("child_process");`)).toEqual(["child_process"]);
    expect(forbiddenImports(`import { fc } from "fast-check";`)).toEqual(["fast-check"]);
  });

  it("allows @spectral/schema, zod and relative imports", () => {
    const ok = [
      `import { parseBundle } from "@spectral/schema";`,
      `import type { Claim } from "@spectral/schema";`,
      `import { z } from "zod";`,
      `import { a } from "./a.js";`,
      `import { b } from "../b.js";`,
      `const m = await import("./c.js");`,
    ].join("\n");
    expect(forbiddenImports(ok)).toEqual([]);
  });

  it("ignores imports that appear only in comments", () => {
    expect(forbiddenImports(`// import fs from "node:fs";\n/* require("fs") */\nexport {};`)).toEqual([]);
  });

  it("flags fetch, XMLHttpRequest, WebSocket, process and Buffer references", () => {
    expect(forbiddenGlobals(`await fetch(url);`)).toEqual(["fetch"]);
    expect(forbiddenGlobals(`new XMLHttpRequest();`)).toEqual(["XMLHttpRequest"]);
    expect(forbiddenGlobals(`new WebSocket(u);`)).toEqual(["WebSocket"]);
    expect(forbiddenGlobals(`const e = process.env.X;`)).toEqual(["process"]);
    expect(forbiddenGlobals(`Buffer.from("a");`)).toEqual(["Buffer"]);
  });

  it("does not flag look-alike identifiers, property accesses, strings or comments", () => {
    const ok = [
      `const processed = 1; const prefetch = 2; const BufferLike = 3;`,
      `obj.process(x); obj.fetch(y);`,
      `const msg = "failed to fetch process Buffer";`,
      `// uses fetch and process`,
    ].join("\n");
    expect(forbiddenGlobals(ok)).toEqual([]);
  });
});

describe("Classifier boundary: source scan", () => {
  it("discovers non-test sources and excludes test files and test helpers", () => {
    const names = sources.map((s) => s.name);
    expect(names.length).toBeGreaterThan(0);
    expect(names.some((n) => n.endsWith(".test.ts"))).toBe(false);
    expect(names.some((n) => n.includes("test-arbitraries"))).toBe(false);
  });

  it("imports only @spectral/schema, zod or relative modules, with no Node built-ins", () => {
    const offenders = sources
      .map((s) => ({ name: s.name, bad: forbiddenImports(s.code) }))
      .filter((o) => o.bad.length > 0);
    expect(offenders).toEqual([]);
  });

  it("never references fetch, XMLHttpRequest, WebSocket, process or Buffer", () => {
    const offenders = sources
      .map((s) => ({ name: s.name, bad: forbiddenGlobals(s.code) }))
      .filter((o) => o.bad.length > 0);
    expect(offenders).toEqual([]);
  });
});
