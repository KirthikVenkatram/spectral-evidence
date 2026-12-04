import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, waitFor } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { DataContext } from "../data/DataContext.js";
import { pickGrimstone } from "../domain/caseStats.js";
import { drawerSort } from "../domain/liveVerdict.js";
import { capturedBundles, publicAnswerIndex, publicLoader } from "../testing/fixtures.js";
import { Drawer } from "./Drawer.js";
import { PreviewCard } from "./PreviewCard.js";

// Feature: morgue-ui-seance-restyle, task 9.3: home loops.
// **Validates: Requirements 15.4, 15.7, 15.8, 15.9, 15.10, 17.1, 17.2, 17.3**
const here = dirname(fileURLToPath(import.meta.url));
const css = readFileSync(join(here, "HomeScreen.css"), "utf8");
const motion = readFileSync(join(here, "../styles/motion.css"), "utf8");
const previewSource = readFileSync(join(here, "PreviewCard.tsx"), "utf8");
afterEach(cleanup);

/** The declaration block of the first rule whose selector contains `selector`. */
function rule(selector: string): string {
  const i = css.indexOf(`${selector} {`);
  expect(i, selector).toBeGreaterThanOrEqual(0);
  return css.slice(i, css.indexOf("}", i));
}
function keyframes(name: string): string {
  const i = motion.indexOf(`@keyframes ${name} {`);
  expect(i, name).toBeGreaterThanOrEqual(0);
  const next = motion.indexOf("@keyframes", i + 1);
  return motion.slice(i, next < 0 ? undefined : next);
}

describe("home loops: CSS", () => {
  it("flickers the hero accent with stepped keyframes of about 180ms, only while motion is on", () => {
    const r = rule('.home[data-motion="on"] .hero__title .accent');
    expect(r).toMatch(/animation:\s*flicker\s+900ms\s+steps\(1,\s*end\)\s+infinite/);
    expect(keyframes("flicker")).toMatch(/text-shadow/);
  });
  it("sways the planchette 6deg over 1.4s and swings the featured tag 2.5deg every 2.2s", () => {
    expect(rule('.home[data-motion="on"] .preview__planchette-sway')).toMatch(/animation:\s*sway\s+1\.4s/);
    expect(keyframes("sway")).toMatch(/rotate\(-6deg\)[\s\S]*rotate\(6deg\)/);
    expect(rule('.home[data-motion="on"] .drawer--featured:not(:hover, :focus-visible) .drawer-face')).toMatch(
      /animation:\s*toe-swing\s+2\.2s/,
    );
    expect(keyframes("toe-swing")).toMatch(/- 2\.5deg[\s\S]*\+ 2\.5deg/);
  });
  it("tilts the drawer tag to -1.5x in 500ms and returns over 2200ms, lightening the face", () => {
    expect(rule(".drawer-face")).toMatch(/transform 2200ms/);
    const hover = rule(".drawer:hover .drawer-face,\n.drawer:focus-visible .drawer-face");
    expect(hover).toMatch(/rotate\(calc\(var\(--drawer-rot, 0deg\) \* -1\.5\)\)/);
    expect(hover).toMatch(/filter:\s*brightness\(1\.\d+\)/);
    expect(hover).toMatch(/transform 500ms/);
    expect(rule(".drawer:hover,\n.drawer:focus-visible")).toMatch(/border-color:\s*#8c7b5e/i);
  });
  it("runs every home loop only under data-motion=on and never animates layout or colour", () => {
    const loops = css.slice(css.indexOf("/* Home loops"));
    const animated = Array.from(loops.matchAll(/^([^{}\n]+)\{\s*animation:/gm)).map((m) => m[1]!);
    expect(animated.length).toBeGreaterThanOrEqual(5);
    for (const sel of animated) expect(sel).toContain('[data-motion="on"]');
    expect(css).toMatch(/\.home\[data-motion="off"\] \.drawer-face\s*{\s*transition:\s*none/);
    for (const sel of [".drawer-face", ".drawer:hover .drawer-face,\n.drawer:focus-visible .drawer-face"]) {
      expect(rule(sel).match(/transition:[^;]*;/)?.[0]).not.toMatch(/\b(width|height|top|left|margin|color|fill|all)\b/);
    }
  });
  it("uses no timers in the preview card", () => {
    expect(previewSource).not.toMatch(/setInterval|setTimeout|requestAnimationFrame/);
  });
});

describe("home loops: DOM", () => {
  it("builds the mini board teaser from the real verdict word of dd7bede6", async () => {
    const sorted = [...capturedBundles()].sort(drawerSort);
    const bundle = pickGrimstone(sorted)!;
    expect(bundle.bundleId.startsWith("dd7bede6")).toBe(true);
    const full = publicAnswerIndex().find((e) => e.bundleId === bundle.bundleId && e.removedEvidenceId === null)!;
    const { container } = render(
      <DataContext.Provider value={{ bundles: [], rejected: [], answerIndex: publicAnswerIndex(), loader: publicLoader() }}>
        <PreviewCard bundle={bundle} index={0} />
      </DataContext.Provider>,
    );
    await waitFor(() => expect(container.querySelector("svg.preview__board")).not.toBeNull());
    const letters = new Set(Array.from(full.verdict.toUpperCase()).filter((c) => /[A-Z]/.test(c)));
    const covers = Array.from(container.querySelectorAll(".preview__letter-cover")).map((t) => t.getAttribute("data-letter"));
    expect(new Set(covers)).toEqual(letters);
    const wrap = container.querySelector<HTMLElement>(".preview__board-wrap")!;
    const spelled = Array.from(full.verdict).filter((c) => /[A-Z]/i.test(c)).length;
    expect(Number(wrap.dataset.teaserCycleMs)).toBeGreaterThan(spelled * 900);
    const style = container.querySelector("style")!.textContent!;
    expect(style).toContain("@keyframes preview-hop");
    expect(style).toContain("cubic-bezier(.3,.7,.3,1)");
    for (const ch of letters) {
      expect(style).toContain(`@keyframes preview-cover-${ch}`);
      expect(style).toContain(`.home[data-motion="on"] .preview__letter-cover[data-letter="${ch}"]`);
    }
    // final state without loops: lit letters, planchette on the last letter, word present
    expect(new Set(Array.from(container.querySelectorAll(".preview__letter--lit")).map((t) => t.textContent))).toEqual(letters);
    expect(container.querySelector(".preview__verdict")).toHaveTextContent(full.verdict);
    expect(container.querySelector(".preview__planchette")?.getAttribute("transform")).toMatch(/^translate\(/);
    expect(container.querySelector(".preview__planchette > .preview__planchette-sway")).not.toBeNull();
  });
  it("gives each drawer tag a resting angle the hover rotation is derived from", () => {
    const { container } = render(
      <ul>
        {capturedBundles().slice(0, 4).map((b, i) => (
          <Drawer key={b.bundleId} bundle={b} index={i} />
        ))}
      </ul>,
    );
    const faces = Array.from(container.querySelectorAll<HTMLElement>(".drawer-face"));
    expect(faces).toHaveLength(4);
    for (const f of faces) expect(f.style.getPropertyValue("--drawer-rot")).toMatch(/^-?\d+(\.\d+)?deg$/);
  });
});
