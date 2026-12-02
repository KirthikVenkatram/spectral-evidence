// @vitest-environment node
import { mkdtemp, readdir, readFile, rm, stat } from "node:fs/promises";
import { tmpdir } from "node:os";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import react from "@vitejs/plugin-react";
import { build } from "vite";
import { afterAll, beforeAll, describe, expect, it } from "vitest";
import { run } from "./prepare-data";

/**
 * Build-output checks for the static site (Requirements 11.6, 11.7, 12.9).
 * Vite is run with `configFile: false` and `envDir` pointing at an empty temp directory, so no `.env*`
 * file is read. This test never opens an env file.
 */

const BASE = "/spectral-evidence/";
const here = dirname(fileURLToPath(import.meta.url));
const root = resolve(here, "..");

let outDir = "";
let emptyEnvDir = "";
const files = new Map<string, string>();

async function walk(dir: string): Promise<string[]> {
  const out: string[] = [];
  for (const entry of await readdir(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...(await walk(full)));
    else out.push(full);
  }
  return out;
}

const TEXT_EXT = /\.(html|js|css|json|map|txt|svg|mjs)$/;

beforeAll(async () => {
  await run({
    fixturesDir: resolve(root, "../../fixtures/captured"),
    publicDataDir: resolve(root, "public/data"),
  });
  const tmp = await mkdtemp(join(tmpdir(), "morgue-build-"));
  outDir = join(tmp, "out");
  emptyEnvDir = join(tmp, "empty-env");
  const { mkdir } = await import("node:fs/promises");
  await mkdir(emptyEnvDir, { recursive: true });

  await build({
    root,
    base: BASE,
    configFile: false,
    envDir: emptyEnvDir,
    logLevel: "silent",
    plugins: [react()],
    build: { outDir, emptyOutDir: true, sourcemap: false },
  });

  for (const path of await walk(outDir)) {
    if (TEXT_EXT.test(path)) files.set(path.slice(outDir.length + 1), await readFile(path, "utf8"));
  }
}, 300_000);

afterAll(async () => {
  if (outDir) await rm(dirname(outDir), { recursive: true, force: true });
});

describe("static build output", () => {
  it("emits index.html and JS", () => {
    expect(files.has("index.html")).toBe(true);
    expect([...files.keys()].some((f) => f.endsWith(".js"))).toBe(true);
  });

  it("contains no API key names, key shapes or LLM env values", () => {
    const code = [...files.entries()].filter(([f]) => /\.(html|js|css|mjs)$/.test(f));
    const forbidden: Array<[string, RegExp]> = [
      ["LLM_API_KEY", /LLM_API_KEY/],
      ["LLM_BASE_URL", /LLM_BASE_URL/],
      ["LLM_MODEL", /LLM_MODEL/],
      ["gsk_ key", /gsk_[A-Za-z0-9]{8,}/],
      ["sk- key", /\bsk-[A-Za-z0-9_-]{16,}/],
    ];
    for (const [file, text] of code) {
      for (const [label, re] of forbidden) {
        expect(re.test(text), `${label} found in ${file}`).toBe(false);
      }
    }
    // Any LLM_* values present in the process environment must not appear in the output.
    for (const name of ["LLM_API_KEY", "LLM_BASE_URL", "LLM_MODEL"]) {
      const value = process.env[name];
      if (!value || value.length < 8) continue;
      for (const [file, text] of code) {
        expect(text.includes(value), `${name} value found in ${file}`).toBe(false);
      }
    }
  });

  it("does not bundle the investigator or its provider client", () => {
    for (const [file, text] of files) {
      if (!/\.(js|mjs)$/.test(file)) continue;
      expect(text.includes("@spectral/investigator"), `investigator import in ${file}`).toBe(false);
      expect(/chat\/completions/.test(text), `chat client in ${file}`).toBe(false);
      expect(/api\.groq\.com/.test(text), `provider URL in ${file}`).toBe(false);
    }
  });

  it("resolves index.html asset URLs under the base path", () => {
    const html = files.get("index.html") ?? "";
    const urls = [...html.matchAll(/\b(?:src|href)="([^"]+)"/g)].map((m) => m[1] as string);
    const assetUrls = urls.filter((u) => /\.(js|css|svg|png|ico|webmanifest)$/.test(u));
    expect(assetUrls.length).toBeGreaterThan(0);
    for (const url of assetUrls) {
      expect(url.startsWith(BASE), `asset URL ${url}`).toBe(true);
      expect(files.has(url.slice(BASE.length)) || url.endsWith(".ico") || url.endsWith(".png")).toBe(true);
    }
  });

  it("builds data URLs under the base path and ships the data files", async () => {
    const js = [...files.entries()].filter(([f]) => f.endsWith(".js")).map(([, t]) => t).join("\n");
    // The loader receives import.meta.env.BASE_URL, which Vite inlines as the base.
    expect(js.includes(BASE)).toBe(true);
    expect(js.includes("data/bundles/index.json")).toBe(true);
    expect(js.includes("data/index.json")).toBe(true);

    for (const rel of ["data/index.json", "data/bundles/index.json"]) {
      const s = await stat(join(outDir, rel));
      expect(s.isFile()).toBe(true);
    }
    const bundleNames = JSON.parse(files.get("data/bundles/index.json") ?? "[]") as string[];
    expect(bundleNames.length).toBeGreaterThan(0);
    for (const name of bundleNames) expect(files.has(`data/bundles/${name}`)).toBe(true);

    const answerIndex = JSON.parse(files.get("data/index.json") ?? "[]") as Array<{ file: string }>;
    for (const entry of answerIndex) expect(files.has(`data/${entry.file}`)).toBe(true);
  });

  it("copies no env files into the output", async () => {
    const all = await walk(outDir);
    expect(all.some((p) => /(^|\/)\.env(\.|$)/.test(p))).toBe(false);
  });
});
