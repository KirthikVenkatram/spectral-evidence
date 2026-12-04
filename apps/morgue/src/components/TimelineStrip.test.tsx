import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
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

  it("hides the glowing dots from assistive technology", () => {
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
    expect(screen.getByText(/E001 burned/)).toBeInTheDocument();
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

  it("gives the dot of each kind its colour", () => {
    render(<TimelineStrip events={events} presentEvidenceIds={allIds} />);
    const kinds = Array.from(document.querySelectorAll<HTMLElement>(".timeline__item")).map((li) => li.dataset["kind"]);
    expect(kinds).toEqual(["rollout", "termination", "restart"]);
    const dot = document.querySelector<HTMLElement>('[data-kind="termination"] .timeline__dot');
    expect(dot?.style.background).toMatch(/251, 113, 133|#fb7185/i);
  });
});
