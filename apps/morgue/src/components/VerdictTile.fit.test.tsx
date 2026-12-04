import { cleanup, render, screen } from "@testing-library/react";
import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { afterEach, describe, expect, it, vi } from "vitest";
import { GLYPH_EM } from "../domain/dialFont.js";
import { bundleByPod } from "../testing/fixtures.js";
import { TILE_WORD_USABLE_PX, VerdictTile, tileWordSize } from "./VerdictTile.js";

const verdict = vi.hoisted(() => ({ word: "ROLLOUT" }));
vi.mock("../domain/liveVerdict.js", async (importOriginal) => {
  const actual = await importOriginal<typeof import("../domain/liveVerdict.js")>();
  return { ...actual, classifySafely: () => ({ verdict: verdict.word, claims: [], cannotEstablish: [] }) };
});

afterEach(cleanup);
const bundle = bundleByPod("payments-worker-744897fb67-rqszf");

describe("VerdictTile verdict word fits on one line", () => {
  for (const word of ["ROLLOUT", "DELETED", "UNKNOWN", "OOM"]) {
    it(`${word}: no wrapping, and the size fits the tile width`, () => {
      verdict.word = word;
      render(<VerdictTile bundle={bundle} />);
      const el = screen.getByTestId("verdict-tile").querySelector<HTMLElement>(".verdict-tile__word")!;
      expect(el).toHaveTextContent(word);
      expect(el.style.whiteSpace).toBe("nowrap");
      expect(word.length * tileWordSize(word) * GLYPH_EM).toBeLessThanOrEqual(TILE_WORD_USABLE_PX);
      expect(el.style.fontSize).toBe(`${tileWordSize(word)}px`);
    });
  }

  it("scales long words below short ones, and the stylesheet forbids wrapping", () => {
    expect(tileWordSize("UNKNOWN")).toBeLessThan(tileWordSize("OOM"));
    const css = readFileSync(join(dirname(fileURLToPath(import.meta.url)), "VerdictTile.css"), "utf8");
    const rule = /\.verdict-tile__word\s*\{[^}]*\}/.exec(css)![0];
    expect(rule).toContain("white-space: nowrap");
    expect(rule).not.toContain("overflow-wrap");
  });
});
