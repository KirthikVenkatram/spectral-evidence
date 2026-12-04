import { readFileSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import type { DataLoader } from "../data/loader.js";
import { burn, initChallenge } from "../domain/challenge.js";
import { dialFontSize } from "../domain/dialFont.js";
import { evidenceSummary } from "../domain/evidenceSummary.js";
import { excerptFor } from "../domain/excerpt.js";
import { bundleByPod, capturedBundles, publicAnswerIndex, publicLoader } from "../testing/fixtures.js";
import { DataContext } from "../data/DataContext.js";
import { PREVIEW_GLYPH_EM, PREVIEW_WORD_USABLE_PX, PreviewCard, previewWordSize } from "./PreviewCard.js";
import { burnName } from "../testing/burn.js";
import { renderAsked } from "../testing/renderIncident.js";
import { ClaimRow } from "./ClaimRow.js";
import { EvidenceCard } from "./EvidenceCard.js";
import { inViewport } from "./ThreadOverlay.js";
import { VerdictTile } from "./VerdictTile.js";

const here = dirname(fileURLToPath(import.meta.url));
const css = (name: string) => readFileSync(join(here, name), "utf8");

const PAYMENTS = "payments-worker-744897fb67-rqszf";
const payments = () => bundleByPod(PAYMENTS);
const item = (b: EvidenceBundle, id: string) => {
  const found = b.evidence.find((e) => e.id === id);
  if (!found) throw new Error(`no ${id}`);
  return found;
};

beforeEach(() => {
  Element.prototype.scrollIntoView = vi.fn();
  window.location.hash = "";
});
afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("1. Verdict tile cites the claim that produced the verdict", () => {
  it("OOM: confirmed by E001 (the oom claim), not E010 (the node claim)", () => {
    render(<VerdictTile bundle={payments()} />);
    const tile = screen.getByTestId("verdict-tile");
    expect(tile).toHaveTextContent("OOM");
    expect(tile).toHaveTextContent("confirmed · E001");
    expect(tile).not.toHaveTextContent("E010");
  });

  it("ROLLOUT after burning E001: probable by E009 (the rollout claim's real level)", () => {
    const working = burn(initChallenge(payments()), "E001").workingBundle;
    render(<VerdictTile bundle={working} />);
    const tile = screen.getByTestId("verdict-tile");
    expect(tile).toHaveTextContent("ROLLOUT");
    expect(tile).toHaveTextContent("probable · E009");
    expect(tile).not.toHaveTextContent("confirmed");
  });

  it("UNKNOWN shows no claim, even though the node claim is still confirmed", () => {
    const working = burn(initChallenge(bundleByPod("oom-ghost")), "E001").workingBundle;
    render(<VerdictTile bundle={working} />);
    expect(screen.getByTestId("verdict-tile")).toHaveTextContent("no claim supported");
  });
});

describe("2. Change summary diffs the live classifier findings", () => {
  it("burning E001 on payments-worker reads 'oom: confirmed -> gone' and 'verdict: OOM -> ROLLOUT'", async () => {
    await renderAsked(payments());
    await userEvent.click(screen.getByRole("button", { name: burnName("E001") }));
    const summary = await screen.findByTestId("change-summary");
    expect(summary).toHaveTextContent("oom: confirmed → gone");
    expect(summary).toHaveTextContent("verdict: OOM → ROLLOUT");
    // LLM claim ids are numbered fresh per answer and are never diffed.
    expect(summary).not.toHaveTextContent(/\ba\d+:/);
  });
});

function loaderFor(bundles: EvidenceBundle[]): DataLoader {
  return {
    loadBundles: async () => ({ bundles, rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: [] }),
    loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
  };
}

describe("3. Home opens and features the container_terminated Grimstone bundle", () => {
  it("Open the Grimstone case goes to dd7bede6 and that drawer is featured", async () => {
    render(<App loader={loaderFor(capturedBundles())} />);
    await screen.findByText("Open a drawer to question the spirits");
    expect(screen.getByText("Featured · the Grimstone case").closest("li, a, button, article")).toHaveTextContent(PAYMENTS);
    await userEvent.click(screen.getByRole("button", { name: "Open the Grimstone case" }));
    await waitFor(() => expect(window.location.hash).toMatch(/^#\/incident\/dd7bede6-/));
  });

  it("scales the preview dial font so any verdict word fits", () => {
    expect(dialFontSize("OOM")).toBe(28);
    for (const word of ["OOM", "PROBE", "IMAGE", "ROLLOUT", "DELETED", "UNKNOWN"]) {
      // 0.78em per bold glyph inside the 84px usable width of the disc.
      expect(word.length * dialFontSize(word) * 0.78).toBeLessThanOrEqual(84);
    }
    expect(dialFontSize("DELETED")).toBeLessThan(dialFontSize("OOM"));
  });

  it("the mini board of the pod_deleted case uses the scaled size", async () => {
    const bundle = bundleByPod("payments-worker-744897fb67-p29tq");
    expect(bundle.trigger).toBe("pod_deleted");
    const { container } = render(
      <DataContext.Provider value={{ bundles: [], rejected: [], answerIndex: publicAnswerIndex(), loader: publicLoader() }}>
        <PreviewCard bundle={bundle} index={0} />
      </DataContext.Provider>,
    );
    await waitFor(() => expect(container.querySelector(".preview__verdict")).not.toBeNull());
    const word = container.querySelector<HTMLElement>(".preview__verdict")!;
    expect(word).toHaveTextContent("DELETED");
    expect(word.style.fontSize).toBe(`${previewWordSize("DELETED")}px`);
    expect(container.querySelector("svg.preview__board")).not.toBeNull();
    const lit = Array.from(container.querySelectorAll(".preview__letter--lit")).map((t) => t.textContent);
    expect(new Set(lit)).toEqual(new Set("DELETED"));
    for (const w of ["OOM", "PROBE", "IMAGE", "ROLLOUT", "DELETED", "UNKNOWN"]) {
      expect(w.length * previewWordSize(w) * PREVIEW_GLYPH_EM).toBeLessThanOrEqual(PREVIEW_WORD_USABLE_PX);
    }
  });
});

describe("4. Cited cards show a focused excerpt", () => {
  it("keeps the quoted line plus one line of context, with gaps marked", () => {
    const content = ["a", "b", "c", "QUOTE here", "d", "e"].join("\n");
    expect(excerptFor(content, ["QUOTE"])).toEqual({ text: ["…", "c", "QUOTE here", "d", "…"].join("\n"), trimmed: true });
    expect(excerptFor(content, ["absent"])).toBeNull();
  });

  it("the E001 card shows the OOMKilled lines, highlighted, and Show full content restores the JSON", async () => {
    const e001 = item(payments(), "E001");
    render(<EvidenceCard item={e001} citedBy={["a1"]} citedQuotes={["OOMKilled"]} />);
    const pre = document.querySelector("pre")!;
    expect(pre).toHaveAttribute("data-excerpt", "true");
    expect(pre.textContent).toContain('"reason": "OOMKilled"');
    expect(pre.textContent).toContain('"exitCode": 137');
    expect(pre.textContent).not.toContain("CrashLoopBackOff");
    expect(pre.querySelector(".quote-cited")?.textContent).toBe("OOMKilled");
    await userEvent.click(screen.getByRole("button", { name: "Show full content" }));
    expect(pre.textContent).toBe(e001.content);
  });
});

describe("5. Compact rows summarize JSON evidence", () => {
  const b = payments();
  it.each([
    ["E001", "OOMKilled, exit 137"],
    ["E008", "python:3.12-alpine · 128Mi memory limit"],
    ["E009", "rev 2 · release v2.4.0"],
    ["E010", "MemoryPressure False"],
    ["E011", "checkout-api-84bc5bc8f-hspsf · Running"],
  ])("%s -> %s", (id, expected) => {
    expect(evidenceSummary(item(b, id))).toBe(expected);
  });

  it("no row of any captured bundle starts with '{'", () => {
    for (const bundle of capturedBundles()) for (const e of bundle.evidence) expect(evidenceSummary(e).startsWith("{")).toBe(false);
  });
});

describe("6. Answer card styling", () => {
  const parchment = css("Parchment.css");
  it("keeps the Paper_Card gradient and 20px inner padding over the list reset", () => {
    expect(css("../styles/theme.css")).toMatch(/\.paper\s*{[^}]*radial-gradient/);
    expect(parchment).toMatch(/\.answer-card > \.answer-card__inner\s*{[^}]*padding:\s*20px/);
    const reset = parchment.indexOf(".parchment__claims,\n.claim-row__citations");
    expect(parchment.indexOf(".answer-card > .answer-card__inner")).toBeGreaterThan(reset);
  });
  it("never underlines the claim text and hides the ring on mouse focus only", () => {
    expect(parchment).not.toMatch(/claim-row[^{]*{[^}]*text-decoration:\s*underline/);
    expect(parchment).toMatch(/\.claim-row__text\s*{[^}]*text-decoration:\s*none/);
    expect(parchment).toMatch(/\.claim-row__body:focus:not\(:focus-visible\)\s*{[^}]*outline:\s*none/);
  });
});

describe("7. Threads sit behind opaque panels and skip off-screen cards", () => {
  const page = css("IncidentPage.css");
  it("puts the overlay below the panels and makes the panels opaque", () => {
    const overlayZ = Number(/\.thread-overlay\s*{[^}]*z-index:\s*(-?\d+)/.exec(page)?.[1]);
    const panelZ = Number(
      /\.incident__columns > \.evidence-board,\s*\.incident__columns > \.dial-col,\s*\.incident__columns > \.answer-col\s*{[^}]*z-index:\s*(-?\d+)/.exec(page)?.[1],
    );
    expect(panelZ).toBeGreaterThan(overlayZ);
    // The opaque Panel surface: solid panel tokens, no translucent rgba or blur.
    const theme = readFileSync(join(here, "../styles/theme.css"), "utf8");
    const panelRule = /\.panel,\s*\.glass\s*{([^}]*)}/.exec(theme)?.[1] ?? "";
    expect(panelRule).toMatch(/var\(--panel-top\)/);
    expect(panelRule).not.toMatch(/rgba?\(|backdrop-filter/);
  });
  it("treats a card outside the viewport as not visible", () => {
    const h = window.innerHeight;
    expect(inViewport({ top: 10, bottom: 80, left: 0, right: 300 })).toBe(true);
    expect(inViewport({ top: -200, bottom: -10, left: 0, right: 300 })).toBe(false);
    expect(inViewport({ top: h + 10, bottom: h + 90, left: 0, right: 300 })).toBe(false);
  });
});

describe("8. Supporting facts show each evidence chip once", () => {
  it("dedupes repeated evidence ids on a supporting claim", () => {
    const claim = {
      id: "rollout",
      text: "a new revision rolled out",
      level: "probable" as const,
      citations: [
        { evidenceId: "E009", quote: "revision" },
        { evidenceId: "E009", quote: "release v2.4.0" },
        { evidenceId: "E001", quote: "OOMKilled" },
      ],
    };
    render(
      <ul>
        <ClaimRow claim={claim} />
      </ul>,
    );
    const chips = within(screen.getByRole("list", { name: "Citations for claim rollout" })).getAllByRole("button");
    expect(chips.map((c) => c.textContent)).toEqual(["E009", "E001"]);
  });
});
