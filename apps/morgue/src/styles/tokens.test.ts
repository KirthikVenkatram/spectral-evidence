// @vitest-environment node
import { readdirSync, readFileSync } from "node:fs";
import { dirname, resolve } from "node:path";
import { fileURLToPath } from "node:url";
import { describe, expect, it } from "vitest";

const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(resolve(here, "tokens.css"), "utf8");

type Rgba = { r: number; g: number; b: number; a: number };

/** Value of a custom property declared in tokens.css. */
function token(name: string): string {
  const m = new RegExp(`${name}:\\s*([^;]+);`).exec(css);
  if (!m) throw new Error(`token ${name} not found`);
  return (m[1] as string).trim();
}

function parseColour(value: string): Rgba {
  const v = value.trim();
  let m = /^#([0-9a-f]{6})$/i.exec(v);
  if (m) {
    const h = m[1] as string;
    return { r: parseInt(h.slice(0, 2), 16), g: parseInt(h.slice(2, 4), 16), b: parseInt(h.slice(4, 6), 16), a: 1 };
  }
  m = /^rgb\(\s*(\d+)\s+(\d+)\s+(\d+)\s*(?:\/\s*([\d.]+)(%?))?\s*\)$/.exec(v);
  if (m) {
    const alpha = m[4] === undefined ? 1 : m[5] === "%" ? Number(m[4]) / 100 : Number(m[4]);
    return { r: Number(m[1]), g: Number(m[2]), b: Number(m[3]), a: alpha };
  }
  throw new Error(`cannot parse colour ${value}`);
}

function over(fg: Rgba, bg: Rgba): Rgba {
  const a = fg.a;
  return {
    r: fg.r * a + bg.r * (1 - a),
    g: fg.g * a + bg.g * (1 - a),
    b: fg.b * a + bg.b * (1 - a),
    a: 1,
  };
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

const bg = parseColour(token("--bg"));
const glass = over(parseColour(token("--glass")), bg);

/** Text colours used for small text, and the surfaces they sit on. */
const TEXT_PAIRS = ["--text", "--text-3", "--text-2", "--teal", "--violet", "--rose", "--amber", "--blue", "--link"];

describe("design tokens", () => {
  it("defines the colours from the brief", () => {
    expect(token("--bg")).toBe("#07080c");
    expect(token("--text")).toBe("#e6e8ef");
    expect(token("--text-2")).toBe("#9aa3b5");
    expect(token("--muted")).toBe("#6b7385");
    expect(token("--teal")).toBe("#5eead4");
    expect(token("--violet")).toBe("#a78bfa");
    expect(token("--rose")).toBe("#fb7185");
    expect(token("--amber")).toBe("#fbbf24");
    expect(token("--radius-panel")).toBe("18px");
    expect(token("--hit")).toBe("44px");
  });

  it("defines glass and aurora colours", () => {
    const g = parseColour(token("--glass"));
    expect([g.r, g.g, g.b, g.a]).toEqual([16, 18, 26, 0.65]);
    const b = parseColour(token("--glass-border"));
    expect([b.r, b.g, b.b, b.a]).toEqual([255, 255, 255, 0.08]);
    const v = parseColour(token("--aurora-violet"));
    expect([v.r, v.g, v.b, v.a]).toEqual([124, 58, 237, 0.3]);
    const t = parseColour(token("--aurora-teal"));
    expect([t.r, t.g, t.b, t.a]).toEqual([20, 184, 166, 0.22]);
  });

  it.each(TEXT_PAIRS)("%s has at least 4.5:1 on the page and on glass", (name) => {
    const fg = parseColour(token(name));
    expect(ratio(fg, bg)).toBeGreaterThanOrEqual(4.5);
    expect(ratio(fg, glass)).toBeGreaterThanOrEqual(4.5);
  });

  it("keeps muted out of the small-text list because it is below 4.5:1", () => {
    const muted = parseColour(token("--muted"));
    expect(TEXT_PAIRS).not.toContain("--muted");
    expect(ratio(muted, bg)).toBeLessThan(4.5);
    expect(ratio(muted, bg)).toBeGreaterThanOrEqual(3);
  });

  it("never sets small text in muted: no `color:` declaration in src CSS uses it", () => {
    const srcDir = resolve(here, "..");
    const files: string[] = [];
    const walk = (dir: string) => {
      for (const entry of readdirSync(dir, { withFileTypes: true })) {
        const p = resolve(dir, entry.name);
        if (entry.isDirectory()) walk(p);
        else if (entry.name.endsWith(".css")) files.push(p);
      }
    };
    walk(srcDir);
    expect(files.length).toBeGreaterThan(0);
    const offenders = files.filter((f) =>
      /(^|[;{\s])color:\s*(var\(--muted\)|#6b7385)/i.test(readFileSync(f, "utf8")),
    );
    expect(offenders).toEqual([]);
  });

  it.each(["--muted", "--violet", "--teal", "--rose", "--amber"])(
    "%s has at least 3:1 as a border, graphic or large text on the page and on glass",
    (name) => {
      const c = parseColour(token(name));
      expect(ratio(c, bg)).toBeGreaterThanOrEqual(3);
      expect(ratio(c, glass)).toBeGreaterThanOrEqual(3);
    },
  );

  it("blends translucent glass over the page before measuring contrast", () => {
    const raw = parseColour(token("--glass"));
    expect(raw.a).toBeLessThan(1);
    expect(glass.a).toBe(1);
    expect(Math.round(glass.r)).toBe(Math.round(16 * 0.65 + 7 * 0.35));
    expect(ratio(parseColour(token("--text")), glass)).not.toBeCloseTo(ratio(parseColour(token("--text")), bg), 2);
  });

  it("gives the violet focus ring at least 3:1 on the page and on glass", () => {
    const ring = parseColour(token("--violet"));
    expect(token("--focus-ring")).toBe("var(--violet)");
    expect(ratio(ring, bg)).toBeGreaterThanOrEqual(3);
    expect(ratio(ring, glass)).toBeGreaterThanOrEqual(3);
  });

  it("gives the dark button text 4.5:1 on both ends of the primary gradient", () => {
    const dark = parseColour("#07080c");
    for (const stop of ["#5eead4", "#a78bfa"]) expect(ratio(dark, parseColour(stop))).toBeGreaterThanOrEqual(4.5);
  });

  it("names the three font families with fallbacks", () => {
    expect(token("--font-ui")).toMatch(/^Geist,.*sans-serif$/);
    expect(token("--font-accent")).toMatch(/^"Instrument Serif",.*serif$/);
    expect(token("--font-mono")).toMatch(/^"Geist Mono",.*monospace$/);
  });
});
