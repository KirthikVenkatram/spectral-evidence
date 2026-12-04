import { readFileSync, readdirSync, statSync } from "node:fs";
import { dirname, join, relative } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";
import { formatTeaserLine, teaserLines } from "../domain/teaserLines.js";
import { capturedBundles, publicAnswer, publicAnswerIndex } from "../testing/fixtures.js";

// Feature: morgue-ui-seance-restyle, task 2.8: the home page shows only data read from the bundles
// and the Answer_Index. No pod name, verdict, count or teaser text is written into the source.
// **Validates: Requirements 1.5, 4.1, 4.3, 4.6, 4.7**

const SRC = join(dirname(fileURLToPath(import.meta.url)), "..");

/** Every non-test, non-fixture TypeScript source file under `src`. */
function sourceFiles(dir: string = SRC): string[] {
  return readdirSync(dir).flatMap((name) => {
    const path = join(dir, name);
    if (statSync(path).isDirectory()) return name === "testing" || /fixture/i.test(name) ? [] : sourceFiles(path);
    if (!/\.(ts|tsx)$/.test(name) || /\.test\.(ts|tsx)$/.test(name) || /fixture/i.test(name)) return [];
    return [path];
  });
}

/** Source text without comments, so a doc comment that names an example does not count as display text. */
function code(path: string): string {
  return readFileSync(path, "utf8")
    .replace(/\/\*[\s\S]*?\*\//g, "")
    .replace(/(^|[^:"'`])\/\/.*$/gm, "$1");
}

const files = sourceFiles().map((path) => ({ file: relative(SRC, path), text: code(path) }));
const HOME_COMPONENTS = ["HomeScreen.tsx", "HomeHeader.tsx", "Drawer.tsx", "PreviewCard.tsx", "ToeTag.tsx"].map((f) =>
  join("components", f),
);

function offenders(test: (text: string) => boolean, scope: readonly { file: string; text: string }[] = files): string[] {
  return scope.filter((f) => test(f.text)).map((f) => f.file);
}

describe("no hard-coded bundle data in src", () => {
  it("scans the source files, including every home component", () => {
    const names = files.map((f) => f.file);
    expect(names.length).toBeGreaterThan(10);
    for (const f of HOME_COMPONENTS) expect(names).toContain(f);
    expect(names.some((n) => n.includes(".test."))).toBe(false);
  });

  it("contains no pod name from any bundle", () => {
    for (const b of capturedBundles()) {
      expect(offenders((t) => t.includes(b.pod.name)), b.pod.name).toEqual([]);
    }
  });

  it("contains no teaser text", () => {
    const index = publicAnswerIndex();
    const lines = [...new Set(index.map((e) => e.bundleId))].flatMap((id) =>
      teaserLines(index, id, publicAnswer, "E007", () => null).map(formatTeaserLine),
    );
    expect(lines.length).toBeGreaterThan(0);
    for (const line of lines) expect(offenders((t) => t.includes(line)), line).toEqual([]);
    expect(offenders((t) => /Burn E\d{3} →/.test(t))).toEqual([]);
  });

  it("contains no hard-coded case, drawer or evidence count", () => {
    expect(offenders((t) => /\b\d+ cases\b/.test(t))).toEqual([]);
    expect(offenders((t) => /["'`>](DRAWER|CASE) \d{3}\b/.test(t))).toEqual([]);
    expect(offenders((t) => /["'`>]\s*\d+ \/ \d+\s*["'`<]/.test(t))).toEqual([]);
    expect(offenders((t) => /\d+ evidence · \d+ missing/.test(t))).toEqual([]);
  });

  it("home components contain no verdict word from the Answer_Index", () => {
    const home = files.filter((f) => HOME_COMPONENTS.includes(f.file));
    const verdicts = [...new Set([...publicAnswerIndex().map((e) => e.verdict)])];
    expect(verdicts).toContain("OOM");
    for (const v of verdicts) {
      expect(offenders((t) => new RegExp(`\\b${v}\\b`).test(t), home), v).toEqual([]);
    }
  });
});
