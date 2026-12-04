// @vitest-environment node
import { readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

// Feature: morgue-ui-seance-restyle, task 1.4.
// **Validates: Requirements 2.1, 2.2, 2.3, 2.4, 2.5, 2.6, 2.7, 2.8, 14.3, 18.10**

const here = dirname(fileURLToPath(import.meta.url));
const read = (name: string) => readFileSync(resolve(here, name), "utf8");
const css = read("tokens.css");

type Rgba = { r: number; g: number; b: number; a: number };

/** Value of a custom property declared in tokens.css. */
function token(name: string): string {
  const m = new RegExp(`(?:^|[\\s;{])${name}:\\s*([^;]+);`).exec(css);
  if (!m) throw new Error(`token ${name} not found`);
  return (m[1] as string).trim();
}

function parseColour(value: string): Rgba {
  const v = value.trim();
  const m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) {
    const h = m[1] as string;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  throw new Error(`cannot parse colour ${value}`);
}

function luminance(c: Rgba): number {
  const lin = (v: number) => {
    const s = v / 255;
    return s <= 0.03928 ? s / 12.92 : ((s + 0.055) / 1.055) ** 2.4;
  };
  return 0.2126 * lin(c.r) + 0.7152 * lin(c.g) + 0.0722 * lin(c.b);
}

function ratio(a: Rgba, b: Rgba): number {
  const [hi, lo] = [luminance(a), luminance(b)].sort((x, y) => y - x) as [number, number];
  return (hi + 0.05) / (lo + 0.05);
}

const colour = (name: string) => parseColour(token(name));

describe("design tokens (Requirement 2)", () => {
  const values: Array<[string, string]> = [
    ["--bg", "#0b0908"],
    ["--bg-top", "#22170f"],
    ["--panel-top", "#17110d"],
    ["--panel-bottom", "#120d0a"],
    ["--line", "#2a211a"],
    ["--bone", "#e9dfc9"],
    ["--bone-hi", "#f1e8d4"],
    ["--muted", "#b8ac95"],
    ["--paper", "#e8dcc0"],
    ["--paper-hi", "#efe4cb"],
    ["--paper-lo", "#dcc9a3"],
    ["--tag", "#d9c9a3"],
    ["--ink", "#2a1f17"],
    ["--amber", "#f2b35a"],
    ["--mint", "#9ff2cf"],
    ["--mint-hl-bg", "#cdebd9"],
    ["--mint-hl-fg", "#143a2a"],
    ["--mint-line", "#2f6b50"],
    ["--ember", "#ff6a4d"],
    ["--ember-ink", "#8e1f19"],
  ];

  it.each(values)("%s is %s", (name, hex) => {
    expect(token(name).toLowerCase()).toBe(hex);
  });

  it("defines the hit size and uses amber for the focus ring (2.4)", () => {
    expect(token("--hit")).toBe("44px");
    expect(token("--focus-ring")).toBe("var(--amber)");
  });

  it("names the font families with fallbacks", () => {
    expect(token("--font-label")).toMatch(/^Cinzel,.*serif$/);
    expect(token("--font-accent")).toMatch(/^"IM Fell English",.*serif$/);
    expect(token("--font-ui")).toMatch(/^Inter,.*sans-serif$/);
    expect(token("--font-mono")).toMatch(/^"JetBrains Mono",.*monospace$/);
  });

  it("defines no violet value anywhere in the token sheet (2.8)", () => {
    // The legacy aliases are gone.
    expect(css).not.toMatch(/--(text|text-2|text-3|teal|violet|rose|blue|glass|glass-solid|glass-border|link|link-hover|aurora-violet|aurora-teal)\s*:/);
    for (const hex of css.match(/#[0-9a-f]{6}\b/gi) ?? []) {
      const { r, g, b } = parseColour(hex);
      // Violet: blue and red both clearly above green.
      expect(b > g + 30 && r > g + 20, `${hex} looks violet`).toBe(false);
    }
  });
});

describe("contrast (Requirement 14.3), against --bg #0B0908", () => {
  const bg = colour("--bg");
  const pairs: Array<[string, string, string, number]> = [
    ["--bone", "--bg", "text", 15.0],
    ["--muted", "--bg", "text", 8.9],
    ["--muted", "--panel-top", "text", 8.3],
    ["--amber", "--bg", "text", 10.8],
    ["--mint", "--bg", "text", 15.2],
    ["--ember", "--bg", "text", 7.0],
    ["--ink", "--paper", "text", 11.8],
    ["--ember-ink", "--tag", "text", 5.4],
    ["--mint-hl-fg", "--mint-hl-bg", "text", 9.9],
  ];

  it("is measured against --bg #0B0908", () => {
    expect(bg).toEqual({ r: 11, g: 9, b: 8, a: 1 });
  });

  it.each(pairs)("%s on %s is at least 4.5:1 and matches the design table (%s ~ %d)", (fg, back, _kind, expected) => {
    const r = ratio(colour(fg), colour(back));
    expect(r).toBeGreaterThanOrEqual(4.5);
    expect(Math.abs(r - expected)).toBeLessThan(0.15);
  });

  it("gives the amber focus ring at least 3:1 on the page and the panel", () => {
    const ring = colour("--amber");
    expect(ratio(ring, bg)).toBeGreaterThanOrEqual(3);
    expect(ratio(ring, colour("--panel-top"))).toBeGreaterThanOrEqual(3);
  });

  it("gives the primary button text (--bg on --amber) at least 4.5:1", () => {
    expect(ratio(bg, colour("--amber"))).toBeGreaterThanOrEqual(4.5);
  });
});

describe("migrated files sweep (Requirements 2.7, 2.8, 18.10)", () => {
  // Every stylesheet is migrated; the legacy aliases no longer exist.
  const migrated = ["theme.css", "motion.css", "tokens.css", "../App.css"];
  const legacyRef = /var\(\s*--(text|text-2|text-3|teal|violet|rose|blue|glass(?:-solid|-border)?|link|link-hover|aurora-[a-z]+)\s*[,)]/;
  const violetHex = /#(?:a78bfa|7c3aed|8b5cf6|c4b5fd|6d28d9)\b|rgb\(\s*124\s+58\s+237|rgb\(\s*167\s+139\s+250/i;
  const violetWord = /\bviolet\b|\bpurple\b/i;

  it.each(migrated)("%s has no legacy --teal/--violet/--rose/--glass reference and no violet colour", (file) => {
    const text = read(file);
    expect(text).not.toMatch(legacyRef);
    expect(text).not.toMatch(violetHex);
    // Comments may not mention it either: strip them, then look for violet-named colour values.
    const code = text.replace(/\/\*[\s\S]*?\*\//g, "");
    expect(code).not.toMatch(violetWord);
  });

  it("tokens.css defines no violet hex or rgb value", () => {
    expect(css).not.toMatch(violetHex);
  });
});
