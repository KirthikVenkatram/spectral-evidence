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

  it("shows no ring on a page heading focused from code, and keeps :focus-visible for controls", () => {
    expect(theme).toMatch(/h1\[tabindex="-1"\]:focus\s*{[^}]*outline:\s*none/);
    expect(theme).toMatch(/(^|\n):focus-visible\s*{/);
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
      "claim-row__body",
      "change-summary__restore",
      "threads-toggle",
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

describe("plain controls and legacy tokens", () => {
  it("gives no Control class a texture (gradient or image)", () => {
    const controls = [".btn", ".filter-control__option", ".citation-chip", ".question-picker__chip", ".question-picker__input", ".evidence-card-toggle", ".evidence-card-burn", ".evidence-row__toggle", ".evidence-row__burn", ".threads-toggle", ".claim-row__body", ".incident-bar__restore", ".home-header__link", ".home-header__github", ".summon", ".timeline__link"];
    for (const f of files) {
      for (const m of f.text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const selectors = m[1]!.split(",").map((x) => x.trim());
        for (const c of controls) {
          // The selector is the control class itself, optionally with pseudo-classes, and not a descendant.
          const own = selectors.some((sel) => sel.startsWith(c) && !/\s/.test(sel) && !sel.slice(c.length).startsWith("__") && !sel.slice(c.length).startsWith("--") && !sel.includes("::"));
          if (own) expect(m[2], `${c} in ${f.file}`).not.toMatch(/gradient|url\(/);
        }
      }
    }
  });

  it("puts no radial or conic gradient on any hit-area Control class", () => {
    const names = [".btn", ".summon", ".question-picker__input", "incident-bar__brand", "incident-bar__crumb", "incident-bar__restore", "timeline__body", "timeline__link", "filter-control__option", "citation-chip", "evidence-card-toggle", "evidence-card-burn", "evidence-row__toggle", "evidence-row__burn", "question-picker__chip", "claim-row__body", "change-summary__restore", "threads-toggle", "home-header__link", "home-header__github"];
    const controls = names.map((c) => (c.startsWith(".") ? c : `.${c}`));
    for (const f of files) {
      for (const m of f.text.replace(/\/\*[\s\S]*?\*\//g, "").matchAll(/([^{}]+)\{([^}]*)\}/g)) {
        const selectors = m[1]!.split(",").map((x) => x.trim());
        const own = selectors.some((sel) => controls.some((c) => sel.startsWith(c) && !/\s/.test(sel) && !/^[_-]/.test(sel.slice(c.length)) && !sel.includes("::")));
        if (own) expect(m[2], `${m[1]!.trim()} in ${f.file}`).not.toMatch(/(radial|conic)-gradient/);
      }
    }
  });

  it("references no legacy token or .glass anywhere in src styles or markup", () => {
    const legacy = /var\(\s*--(text|text-2|text-3|teal|violet|rose|blue|glass|glass-solid|glass-border|link|link-hover|aurora-violet|aurora-teal)\s*[,)]/;
    for (const f of files) expect(f.text, f.file).not.toMatch(legacy);
    expect(theme).not.toMatch(/\.glass/);
    const tsx = allFiles(srcRoot, ".tsx").filter((f) => !f.file.endsWith(".test.tsx"));
    for (const f of tsx) expect(f.text, f.file).not.toMatch(/className="[^"]*\bglass\b/);
  });

  it("defines no unused legacy keyframe", () => {
    for (const name of ["spin", "float", "pulse", "lit"]) expect(motion).not.toMatch(new RegExp(`@keyframes ${name}(?![\\w-])`));
  });
});

describe("decorative layers, hover and page-hidden rules", () => {
  const read = (rel: string) => readFileSync(resolve(srcRoot, rel), "utf8");

  it("marks AmbientFog, DustMotes and BurnFx aria-hidden", () => {
    for (const f of ["components/AmbientFog.tsx", "components/DustMotes.tsx", "components/BurnFx.tsx"]) {
      expect(read(f), f).toMatch(/aria-hidden="true"/);
    }
  });

  it("pauses every animation while the page is hidden", () => {
    expect(theme).toMatch(/\[data-page-hidden="true"\]\s*\*\s*,[\s\S]*?\[data-page-hidden="true"\]\s*\*::after\s*{[^}]*animation-play-state:\s*paused !important/);
  });

  it("brightens buttons by 6% and turns links amber on hover", () => {
    expect(theme).toMatch(/button:not\(:disabled\):hover,\s*\.btn:not\(:disabled\):hover\s*{[^}]*filter:\s*brightness\(1\.06\)/);
    expect(theme).toMatch(/a:hover\s*{[^}]*color:\s*var\(--amber\)/);
  });
});
