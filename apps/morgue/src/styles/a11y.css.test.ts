// @vitest-environment node
import { readFileSync, readdirSync } from "node:fs";
import { dirname, join, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const srcRoot = resolve(here, "..");

function allCss(dir: string): Array<{ file: string; text: string }> {
  const out: Array<{ file: string; text: string }> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...allCss(full));
    else if (entry.name.endsWith(".css")) out.push({ file: full.slice(srcRoot.length + 1), text: readFileSync(full, "utf8") });
  }
  return out;
}

function allFiles(dir: string, ext: string): Array<{ file: string; text: string }> {
  const out: Array<{ file: string; text: string }> = [];
  for (const entry of readdirSync(dir, { withFileTypes: true })) {
    if (entry.name === "node_modules") continue;
    const full = join(dir, entry.name);
    if (entry.isDirectory()) out.push(...allFiles(full, ext));
    else if (entry.name.endsWith(ext)) out.push({ file: full.slice(srcRoot.length + 1), text: readFileSync(full, "utf8") });
  }
  return out;
}

const theme = readFileSync(resolve(here, "theme.css"), "utf8");
const motion = readFileSync(resolve(here, "motion.css"), "utf8");
const files = allCss(srcRoot);
const all = files.map((f) => f.text).join("\n");

describe("global stylesheet rules", () => {
  it("shows a violet focus ring of at least 2px", () => {
    expect(theme).toMatch(/:focus-visible\s*{[^}]*outline:\s*(\d+)px solid var\(--focus-ring\)/);
    const px = Number(/:focus-visible\s*{[^}]*outline:\s*(\d+)px/.exec(theme)?.[1]);
    expect(px).toBeGreaterThanOrEqual(2);
  });

  it("defines the 44px hit-area helper", () => {
    expect(readFileSync(resolve(here, "tokens.css"), "utf8")).toMatch(/--hit:\s*44px/);
    expect(theme).toMatch(/\.hit::after\s*{[^}]*width:\s*max\(100%,\s*var\(--hit\)\)/);
    expect(theme).toMatch(/\.hit::after\s*{[^}]*height:\s*max\(100%,\s*var\(--hit\)\)/);
  });

  it("turns every animation and transition off under reduced motion", () => {
    const block = /@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*?)\n}\s*$/m.exec(theme);
    expect(block).not.toBeNull();
    expect(block?.[1]).toMatch(/animation:\s*none !important/);
    expect(block?.[1]).toMatch(/transition:\s*none !important/);
  });

  it("defines every keyframe from the mockup", () => {
    for (const name of ["flicker", "sway", "drift-a", "drift-b", "mote-rise", "pulse-amber", "pulse-mint", "rise", "thread-dot-in", "burn-spark-rise"]) {
      expect(motion).toMatch(new RegExp(`@keyframes ${name}\\b`));
    }
  });

  it("animates only transform, opacity, filter and box-shadow in the new keyframes (text-shadow allowed for flicker only)", () => {
    // Requirement 15.4 has flicker animate text-shadow; that conflicts with 17.2, so flicker alone is exempt.
    const newNames = ["flicker", "sway", "drift-a", "drift-b", "mote-rise", "pulse-amber", "pulse-mint", "rise"];
    const allowed = new Set(["transform", "opacity", "filter", "box-shadow"]);
    for (const name of newNames) {
      const start = motion.indexOf(`@keyframes ${name}`);
      expect(start, `${name} exists`).toBeGreaterThanOrEqual(0);
      // The body ends at the first blank-line-separated top-level close: a line that is just "}".
      const end = motion.indexOf("\n}\n", start);
      const body = motion.slice(start, end);
      const props = [...body.matchAll(/^\s+([a-z-]+):/gm)].map((m) => m[1]!);
      const ok = name === "flicker" ? new Set([...allowed, "text-shadow"]) : allowed;
      for (const p of props) expect(ok.has(p), `${name} animates ${p}`).toBe(true);
    }
  });

  it("gives every interactive class a 44px target, through the hit rule or its own min-height", () => {
    const tsx = allFiles(srcRoot, ".tsx")
      .filter((f) => !f.file.endsWith(".test.tsx"))
      .map((f) => f.text)
      .join("\n");
    // Controls that rely on the shared .hit::after rule.
    const hitClasses = [
      "incident-bar__brand",
      "incident-bar__crumb",
      "incident-bar__restore",
      "timeline__link",
      "filter-control__option",
      "citation-chip",
      "evidence-card-toggle",
      "evidence-card-burn",
      "evidence-row__toggle",
      "evidence-row__burn",
      "question-picker__chip",
      "home-header__link",
      "home-header__github",
    ];
    for (const cls of hitClasses) {
      const classNames = [...tsx.matchAll(/className=(?:"([^"]*)"|\{`([^`]*)`\})/g)].map((m) => (m[1] ?? m[2] ?? "").replace(/\$\{[^}]*\}/g, " "));
      const owners = classNames.filter((c) => c.split(/\s+/).includes(cls) && !c.includes("--burned")); // burned chips are plain spans
      expect(owners.length, `${cls} is used`).toBeGreaterThan(0);
      for (const c of owners) expect(c.split(/\s+/), `${cls} carries hit`).toContain("hit");
    }
    // Controls that size themselves.
    expect(theme).toMatch(/\.btn\s*{[^}]*min-height:\s*(\d+)px/);
    expect(Number(/\.btn\s*{[^}]*min-height:\s*(\d+)px/.exec(theme)?.[1])).toBeGreaterThanOrEqual(44);
    const page = readFileSync(resolve(srcRoot, "components/IncidentPage.css"), "utf8");
    expect(Number(/\.summon\s*{[^}]*min-height:\s*(\d+)px/.exec(page)?.[1])).toBeGreaterThanOrEqual(44);
  });

  it("covers every keyframe in motion.css with the reduced-motion block", () => {
    const names = [...motion.matchAll(/@keyframes\s+([\w-]+)/g)].map((m) => m[1]!);
    expect(names.length).toBeGreaterThanOrEqual(7);

    const block = /@media \(prefers-reduced-motion: reduce\)\s*{([\s\S]*?)\n}\s*$/m.exec(theme)?.[1] ?? "";
    // The universal selectors reach every element and pseudo-element that can run a keyframe.
    expect(block).toMatch(/(^|\s)\*,/);
    expect(block).toMatch(/\*::before/);
    expect(block).toMatch(/\*::after/);
    expect(block).toMatch(/animation:\s*none !important/);

    // Every animation in the app names a keyframe defined in motion.css, so none escapes the block.
    const defined = new Set(names);
    const used = files
      .filter((f) => !f.file.endsWith("motion.css"))
      .flatMap((f) => [...f.text.matchAll(/animation(?:-name)?:\s*([^;]+);/g)].map((m) => m[1]!));
    for (const decl of used) {
      if (/^none\b/.test(decl.trim())) continue;
      const referenced = [...defined].filter((n) => new RegExp(`(^|\\s)${n}(\\s|$)`).test(decl));
      expect(referenced.length, `animation "${decl}" names a defined keyframe`).toBeGreaterThan(0);
    }
  });

  it("uses muted only as a text colour, never as a surface colour", () => {
    const offenders = files
      .filter((f) => !f.file.startsWith("styles/tokens"))
      .filter((f) => /(^|[;{\s])background(?:-color)?:\s*var\(--muted\)/.test(f.text))
      .map((f) => f.file);
    expect(offenders).toEqual([]);
  });

  it("never sets a font-size under 11px", () => {
    const sizes = [...all.matchAll(/font-size:\s*(\d+(?:\.\d+)?)px/g)].map((m) => Number(m[1]));
    expect(sizes.every((s) => s >= 11)).toBe(true);
  });
});
