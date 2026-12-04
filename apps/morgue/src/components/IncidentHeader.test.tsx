import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceBundle } from "@spectral/schema";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { bundleByPod } from "../testing/fixtures.js";
import { IncidentHeader } from "./IncidentHeader.js";

afterEach(cleanup);

const worker = bundleByPod("payments-worker-744897fb67-rqszf");
const deleted = bundleByPod("payments-worker-744897fb67-p29tq");

function renderHeader(bundle: EvidenceBundle, props: { working?: EvidenceBundle; burnedCount?: number; onRestoreAll?: () => void } = {}) {
  const onRestoreAll = props.onRestoreAll ?? vi.fn();
  render(
    <IncidentHeader
      bundle={bundle}
      working={props.working ?? bundle}
      caseNumber={2}
      burnedCount={props.burnedCount ?? 0}
      onRestoreAll={onRestoreAll}
    />,
  );
  return { onRestoreAll };
}

describe("IncidentHeader", () => {
  it("shows the pod name with 'died at HH:MM' in the accent element", () => {
    renderHeader(worker);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveAttribute("tabindex", "-1");
    expect(h1).toHaveTextContent(`${worker.pod.name} died at 09:44`);
    const accent = h1.querySelector(".accent");
    expect(accent).toHaveTextContent("died at 09:44");
    expect(within(h1).getByText("09:44")).toHaveAttribute("datetime", "2026-12-02T09:44:07Z");
  });

  it("says 'captured at' when the evidence holds no time of death", () => {
    renderHeader(deleted);
    const h1 = screen.getByRole("heading", { level: 1 });
    expect(h1).toHaveTextContent("captured at");
    expect(h1).not.toHaveTextContent("died at");
  });

  it("shows the eyebrow with the case number, namespace and cluster", () => {
    renderHeader(worker);
    expect(
      screen.getByText(`CASE 002 · ${worker.namespace.toUpperCase()} · ${worker.cluster.toUpperCase()}`),
    ).toBeInTheDocument();
  });

  it("shows the trigger, counts and redacted count as chips", () => {
    renderHeader(worker);
    const chips = within(screen.getByRole("list", { name: "Case facts" })).getAllByRole("listitem");
    expect(chips.map((c) => c.textContent)).toEqual([worker.trigger, "12 evidence · 2 missing", "0 secrets redacted"]);
  });

  it("renders the chips as toe tags: ember trigger, plain counts, mint redaction", () => {
    renderHeader(worker);
    const tones = Array.from(document.querySelectorAll(".chips [data-tone]")).map((el) => el.getAttribute("data-tone"));
    expect(tones).toEqual(["ember", "plain", "mint"]);
    expect(document.querySelector(".glass")).toBeNull();
  });

  it("shows a non-zero redacted count from the bundle", () => {
    const redacted: EvidenceBundle = { ...worker, redaction: { ...worker.redaction, redactedCount: 3 } };
    renderHeader(redacted);
    expect(screen.getByText("3 secrets redacted")).toBeInTheDocument();
  });

  it("renders the verdict tile inside the header section, from the working bundle", () => {
    renderHeader(worker);
    const section = document.querySelector(".incident-title");
    expect(section).toContainElement(screen.getByTestId("verdict-tile"));
  });

  it("shows the same content and a static live dot under reduced motion", () => {
    const original = window.matchMedia;
    window.matchMedia = ((query: string) => ({
      matches: query.includes("reduce"),
      media: query,
      addEventListener: () => {},
      removeEventListener: () => {},
      addListener: () => {},
      removeListener: () => {},
      onchange: null,
      dispatchEvent: () => false,
    })) as unknown as typeof window.matchMedia;
    try {
      renderHeader(worker, { burnedCount: 1 });
      expect(screen.getByRole("heading", { level: 1 })).toHaveTextContent("died at 09:44");
      expect(screen.getByText("rules running in your browser")).toBeInTheDocument();
      expect(screen.getByRole("button", { name: "Restore all (1 burned)" })).toBeEnabled();
      const theme = readFileSync(resolve(__dirname, "../styles/theme.css"), "utf8");
      expect(theme).toMatch(/@media \(prefers-reduced-motion: reduce\)[\s\S]*animation: none !important/);
    } finally {
      window.matchMedia = original;
    }
  });

  it("has a breadcrumb with two links to the morgue and the current pod", () => {
    renderHeader(worker);
    const nav = screen.getByRole("navigation", { name: "Breadcrumb" });
    expect(within(nav).getByRole("link", { name: "Spectral Evidence" })).toHaveAttribute("href", "#/");
    const cases = within(nav).getByRole("link", { name: /back to the morgue/i });
    expect(cases).toHaveAttribute("href", "#/");
    expect(cases).toHaveTextContent("Cases");
    expect(within(nav).getByText(worker.pod.name)).toHaveAttribute("aria-current", "page");
  });

  it("shows the live pill with its text, and hides the dot from assistive technology", () => {
    renderHeader(worker);
    const pill = screen.getByText("rules running in your browser");
    expect(pill.querySelector(".live-pill__dot")).toHaveAttribute("aria-hidden", "true");
  });

  it("keeps Restore all disabled until something is burned, then shows the count", async () => {
    const first = renderHeader(worker);
    expect(screen.getByRole("button", { name: "Restore all" })).toBeDisabled();
    cleanup();
    const { onRestoreAll } = renderHeader(worker, { burnedCount: 2 });
    const button = screen.getByRole("button", { name: "Restore all (2 burned)" });
    expect(button).toBeEnabled();
    await userEvent.click(button);
    expect(onRestoreAll).toHaveBeenCalledTimes(1);
    expect(first.onRestoreAll).not.toHaveBeenCalled();
  });

  it("keeps the facts available as a labelled list", () => {
    renderHeader(worker);
    const field = (label: string) => screen.getByText(label, { selector: "dt" }).nextElementSibling;
    expect(field("Namespace")).toHaveTextContent(worker.namespace);
    expect(field("Trigger")).toHaveTextContent(worker.trigger);
    expect(field("Cluster")).toHaveTextContent(worker.cluster);
    expect(field("Collected at")).toHaveTextContent(worker.collectedAt);
  });

  it("shows the rules verdict tile without the phrase 'rules only'", () => {
    renderHeader(worker);
    const tile = screen.getByTestId("verdict-tile");
    expect(tile).toHaveTextContent("Rules verdict");
    expect(tile).toHaveTextContent("OOM");
    expect(tile).toHaveTextContent(/(confirmed|probable|hypothesis) · E\d{3}/);
    expect(document.body.textContent?.toLowerCase()).not.toContain("rules only");
  });

  it("shows 'no claim supported' when the classifier has no claim", () => {
    const stripped: EvidenceBundle = { ...worker, evidence: [] };
    renderHeader(worker, { working: stripped });
    expect(screen.getByTestId("verdict-tile")).toHaveTextContent("no claim supported");
  });
});

describe("IncidentHeader ambient pulses (Req 16, 17)", () => {
  const css = readFileSync(resolve(__dirname, "./IncidentHeader.css"), "utf8");
  const motion = readFileSync(resolve(__dirname, "../styles/motion.css"), "utf8");

  it("renders an aria-hidden amber glow element inside the header", () => {
    renderHeader(worker);
    const glow = document.querySelector(".incident-bar > .incident-bar__glow");
    expect(glow).not.toBeNull();
    expect(glow).toHaveAttribute("aria-hidden", "true");
    expect(glow?.textContent).toBe("");
  });

  it("pulses the glow with pulse-amber every 1.1s, pure CSS", () => {
    expect(css).toMatch(/\.incident-bar__glow\s*\{[^}]*animation:\s*pulse-amber 1\.1s/);
    const kf = /@keyframes pulse-amber\s*\{[\s\S]*?\n\}/.exec(motion)?.[0] ?? "";
    expect(kf).toMatch(/opacity:\s*0\.55/);
    expect(kf).toMatch(/opacity:\s*1;/);
  });

  it("pulses the live dot with pulse-mint", () => {
    renderHeader(worker);
    expect(document.querySelector(".live-pill__dot")).toHaveAttribute("aria-hidden", "true");
    expect(css).toMatch(/\.live-pill__dot\s*\{[^}]*animation:\s*pulse-mint/);
  });

  it("animates only transform, opacity, filter and box-shadow", () => {
    const kf = /@keyframes pulse-(?:amber|mint)\s*\{[\s\S]*?\n\}/g;
    const props = new Set<string>();
    for (const block of motion.match(kf) ?? []) for (const m of block.matchAll(/^\s+([a-z-]+):/gm)) props.add(m[1]!);
    for (const p of props) expect(["opacity", "box-shadow", "transform", "filter"]).toContain(p);
  });
});
