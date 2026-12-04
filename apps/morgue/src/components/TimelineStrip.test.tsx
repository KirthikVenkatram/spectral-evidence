import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { afterEach, describe, expect, it, vi } from "vitest";
import { timelineEvents } from "../domain/timeline.js";
import { bundleByPod } from "../testing/fixtures.js";
import { NO_TIMELINE_TEXT, TimelineStrip } from "./TimelineStrip.js";

afterEach(cleanup);

const bundle = bundleByPod("payments-worker-744897fb67-rqszf");
const events = timelineEvents(bundle);
const allIds = new Set(bundle.evidence.map((e) => e.id));

describe("TimelineStrip", () => {
  it("lists the events in time order as a labelled list with text", () => {
    render(<TimelineStrip events={events} presentEvidenceIds={allIds} />);
    const items = within(screen.getByRole("list", { name: "Timeline" })).getAllByRole("listitem");
    expect(items.map((i) => i.textContent)).toEqual([
      "09:42:58 · E009Rollout: release v2.4.0",
      "09:44:07 · E001OOMKilled, exit 137",
      "09:44:09 · E007Container restarts, BackOff",
    ]);
  });

  it("hides the dots from assistive technology", () => {
    render(<TimelineStrip events={events} presentEvidenceIds={allIds} />);
    const dots = document.querySelectorAll(".timeline__dot");
    expect(dots).toHaveLength(events.length);
    for (const d of dots) expect(d).toHaveAttribute("aria-hidden", "true");
  });

  it("calls onActivate with the evidence ID, like a citation chip", async () => {
    const onActivate = vi.fn();
    render(<TimelineStrip events={events} presentEvidenceIds={allIds} onActivate={onActivate} />);
    await userEvent.click(screen.getByRole("button", { name: /E001/ }));
    expect(onActivate).toHaveBeenCalledWith("E001");
  });

  it("is operable by keyboard", async () => {
    const onActivate = vi.fn();
    render(<TimelineStrip events={events} presentEvidenceIds={allIds} onActivate={onActivate} />);
    screen.getByRole("button", { name: /E009/ }).focus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(onActivate).toHaveBeenCalledTimes(2);
  });

  it("shows 'burned' and no button for an event whose evidence was burned", () => {
    const present = new Set([...allIds].filter((id) => id !== "E001"));
    render(<TimelineStrip events={events} presentEvidenceIds={present} />);
    expect(screen.queryByRole("button", { name: /E001/ })).not.toBeInTheDocument();
    expect(screen.getByText("burned")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: /E009/ })).toBeInTheDocument();
  });

  it("says so when there are no events", () => {
    render(<TimelineStrip events={[]} presentEvidenceIds={allIds} />);
    expect(screen.getByText(NO_TIMELINE_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("list")).not.toBeInTheDocument();
  });

  it("keeps the order and the buttons under reduced motion", async () => {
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
      const onActivate = vi.fn();
      render(<TimelineStrip events={events} presentEvidenceIds={allIds} onActivate={onActivate} />);
      expect(screen.getAllByRole("listitem")).toHaveLength(3);
      await userEvent.click(screen.getByRole("button", { name: /E007/ }));
      expect(onActivate).toHaveBeenCalledWith("E007");
    } finally {
      window.matchMedia = original;
    }
  });

  it("keeps each event's kind and styles no dot inline", () => {
    render(<TimelineStrip events={events} presentEvidenceIds={allIds} />);
    const kinds = Array.from(document.querySelectorAll<HTMLElement>(".timeline__item")).map((li) => li.dataset["kind"]);
    expect(kinds).toEqual(["rollout", "termination", "restart"]);
    for (const d of document.querySelectorAll<HTMLElement>(".timeline__dot")) expect(d.getAttribute("style")).toBeNull();
  });

  it("shows at most 4 events and no placeholder when fewer exist", () => {
    const base = events[0]!;
    const many = Array.from({ length: 6 }, (_, i) => ({ ...base, evidenceId: `X${i}` }));
    const { unmount } = render(<TimelineStrip events={many} presentEvidenceIds={new Set(many.map((m) => m.evidenceId))} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(4);
    unmount();
    render(<TimelineStrip events={events.slice(0, 2)} presentEvidenceIds={allIds} />);
    expect(screen.getAllByRole("listitem")).toHaveLength(2);
  });

  it("marks a burned event with a burned tag and the burned modifier", () => {
    const present = new Set([...allIds].filter((id) => id !== "E001"));
    render(<TimelineStrip events={events} presentEvidenceIds={present} />);
    const burned = document.querySelectorAll(".timeline__item--burned");
    expect(burned).toHaveLength(1);
    expect(within(burned[0] as HTMLElement).getByText("burned")).toHaveClass("timeline__tag");
    expect(document.querySelectorAll(".timeline__tag")).toHaveLength(1);
  });
});

describe("TimelineStrip at 390px (Req 7.5)", () => {
  const css = readFileSync(resolve(__dirname, "./TimelineStrip.css"), "utf8");
  const phone = css.slice(css.indexOf("@media (max-width: 599.98px)"));

  it("scrolls horizontally inside the strip without wrapping", () => {
    expect(phone).toMatch(/\.timeline:not\(\.timeline--empty\)\s*\{[^}]*display:\s*flex/);
    expect(phone).toMatch(/\.timeline:not\(\.timeline--empty\)\s*\{[^}]*flex-wrap:\s*nowrap/);
    expect(phone).toMatch(/\.timeline:not\(\.timeline--empty\)\s*\{[^}]*overflow-x:\s*auto/);
  });

  it("keeps the strip within its parent and gives items a minimum width", () => {
    expect(phone).toMatch(/\.timeline:not\(\.timeline--empty\)\s*\{[^}]*max-width:\s*100%/);
    expect(phone).toMatch(/\.timeline:not\(\.timeline--empty\)\s*\{[^}]*min-width:\s*0/);
    expect(phone).toMatch(/\.timeline__item\s*\{[^}]*flex:\s*0 0 auto[^}]*min-width:\s*200px/);
  });
});

describe("TimelineStrip ambient pulses (Req 17)", () => {
  const css = readFileSync(resolve(__dirname, "./TimelineStrip.css"), "utf8");

  it("pulses live dots amber and keeps burned dots still", () => {
    expect(css).toMatch(/\.timeline__dot\s*\{[^}]*animation:\s*pulse-amber 1\.1s/);
    expect(css).toMatch(/\.timeline__item--burned \.timeline__dot\s*\{[^}]*background:\s*var\(--ember\)[^}]*animation:\s*none/);
  });

  it("puts burned dots inside the burned item, live dots outside it", () => {
    const present = new Set([...allIds].filter((id) => id !== "E001"));
    render(<TimelineStrip events={events} presentEvidenceIds={present} />);
    expect(document.querySelectorAll(".timeline__item--burned .timeline__dot")).toHaveLength(1);
    expect(document.querySelectorAll(".timeline__item:not(.timeline__item--burned) .timeline__dot")).toHaveLength(events.length - 1);
  });
});
