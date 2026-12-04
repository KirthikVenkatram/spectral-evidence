// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(here, "..");

function walk(dir: string, ext: RegExp, out: Array<{ file: string; text: string }> = []) {
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) walk(full, ext, out);
    else if (ext.test(entry.name)) out.push({ file: full.slice(srcRoot.length + 1), text: readFileSync(full, "utf8") });
  }
  return out;
}

const css = walk(srcRoot, /\.css$/).map((f) => ({ ...f, text: f.text.replace(/\/\*[\s\S]*?\*\//g, "") }));
const sources = walk(srcRoot, /\.(ts|tsx)$/).filter(
  (f) => !/\.test\.(ts|tsx)$/.test(f.file) && !f.file.startsWith("testing") && !f.file.includes("test-setup"),
);

const ALLOWED = new Set(["transform", "opacity", "filter", "box-shadow", "translate", "scale", "rotate"]);
// Documented exceptions.
const BURN_COLLAPSE = new Set(["max-height"]);
const FLICKER = new Set(["text-shadow"]);
// Tolerated only because they exist today; flagged in the task report.
// Existing color-only hover/state transitions (background, color, border-color) are also
// tolerated; they are paint-only, flagged here and in the task report.
const TOLERATED = new Set(["stroke-dashoffset", "background-color", "background", "color", "border-color"]);

function keyframeBlocks(text: string): Array<{ name: string; body: string }> {
  const out: Array<{ name: string; body: string }> = [];
  const re = /@keyframes\s+([\w-]+)\s*{/g;
  let m: RegExpExecArray | null;
  while ((m = re.exec(text))) {
    let depth = 1;
    let i = re.lastIndex;
    while (i < text.length && depth > 0) {
      if (text[i] === "{") depth++;
      else if (text[i] === "}") depth--;
      i++;
    }
    out.push({ name: m[1]!, body: text.slice(re.lastIndex, i - 1) });
  }
  return out;
}

function keyframeProps(body: string): string[] {
  const props: string[] = [];
  const re = /([a-z-]+)\s*:/g;
  // Strip selector headers (e.g. "0%, 50% {") then read declarations.
  const decls = body.replace(/[^{}]*{/g, "").replace(/}/g, ";");
  let m: RegExpExecArray | null;
  for (const d of decls.split(";")) {
    re.lastIndex = 0;
    m = re.exec(d.trim());
    if (m && m.index === 0) props.push(m[1]!);
  }
  return props;
}

function transitionProps(text: string): Array<{ prop: string; decl: string }> {
  const out: Array<{ prop: string; decl: string }> = [];
  for (const m of text.matchAll(/(?:^|[;{\s])transition(-property)?\s*:\s*([^;}]+)/g)) {
    const value = m[2]!.trim();
    if (m[1]) {
      for (const p of value.split(",")) out.push({ prop: p.trim(), decl: m[0].trim() });
      continue;
    }
    // split top-level commas (ignore commas inside parentheses)
    const parts: string[] = [];
    let depth = 0;
    let cur = "";
    for (const ch of value) {
      if (ch === "(") depth++;
      if (ch === ")") depth--;
      if (ch === "," && depth === 0) {
        parts.push(cur);
        cur = "";
      } else cur += ch;
    }
    parts.push(cur);
    for (const part of parts) {
      const first = part.trim().split(/\s+/)[0] ?? "";
      if (first === "none" || first.startsWith("var(")) continue;
      out.push({ prop: first, decl: m[0].trim() });
    }
  }
  return out;
}

describe("motion discipline", () => {
  it("uses no setInterval in non-test src files", () => {
    const offenders = sources.filter((f) => /\bsetInterval\s*\(/.test(f.text)).map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  it("keyframes animate only transform, opacity, filter and box-shadow (plus documented exceptions)", () => {
    const bad: string[] = [];
    const tolerated: string[] = [];
    for (const f of css) {
      for (const kf of keyframeBlocks(f.text)) {
        for (const p of keyframeProps(kf.body)) {
          if (ALLOWED.has(p) || p.startsWith("--") || p === "animation-timing-function") continue;
          if (BURN_COLLAPSE.has(p) && /burn|collapse/i.test(kf.name)) continue;
          if (FLICKER.has(p) && /flicker/i.test(kf.name)) continue;
          if (TOLERATED.has(p)) {
            tolerated.push(`${f.file}:${kf.name}:${p}`);
            continue;
          }
          bad.push(`${f.file}:${kf.name}:${p}`);
        }
      }
    }
    expect(bad).toEqual([]);
    // Visible in the test log so the exceptions are flagged, not silent.
    if (tolerated.length) console.warn("tolerated keyframe properties:", tolerated);
  });

  it("transition declarations are limited to transform, opacity, filter and box-shadow (plus tolerated)", () => {
    const bad: string[] = [];
    const tolerated: string[] = [];
    for (const f of css) {
      for (const { prop } of transitionProps(f.text)) {
        if (ALLOWED.has(prop)) continue;
        if (BURN_COLLAPSE.has(prop) || FLICKER.has(prop)) continue;
        if (TOLERATED.has(prop)) {
          tolerated.push(`${f.file}:${prop}`);
          continue;
        }
        bad.push(`${f.file}:${prop}`);
      }
    }
    expect(bad).toEqual([]);
    if (tolerated.length) console.warn("tolerated transition properties:", tolerated);
  });
});
