import { cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import type { DataLoader } from "../data/loader.js";
import { caseStats, pickGrimstone } from "../domain/caseStats.js";
import { classifySafely, drawerSort } from "../domain/liveVerdict.js";
import { formatHm } from "../domain/time.js";
import { headlineClaim } from "../domain/headlineClaim.js";
import { capturedBundles, publicAnswer, publicAnswerIndex, publicLoader } from "../testing/fixtures.js";
import { clearMatchMedia, setReducedMotion } from "../testing/motion.js";
import { GITHUB_URL } from "./HomeHeader.js";

const TAGLINE = "No spectral evidence. Only what the pod left behind.";

function loaderFor(bundles: EvidenceBundle[]): DataLoader {
  return {
    loadBundles: async () => ({ bundles, rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: [] }),
    loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
  };
}

async function renderHome(bundles: EvidenceBundle[] = capturedBundles()) {
  const view = render(<App loader={loaderFor(bundles)} />);
  await screen.findByText("Open a drawer to question the spirits");
  return view;
}

let scrollIntoView: ReturnType<typeof vi.fn>;

beforeEach(() => {
  scrollIntoView = vi.fn();
  Element.prototype.scrollIntoView = scrollIntoView as unknown as typeof Element.prototype.scrollIntoView;
  window.location.hash = "";
});

afterEach(() => {
  cleanup();
  clearMatchMedia();
  window.location.hash = "";
});

describe("HomeScreen hero (11.1, 11.2)", () => {
  it("has one h1, focusable by script, named by the tagline", async () => {
    await renderHome();
    const h1s = screen.getAllByRole("heading", { level: 1 });
    expect(h1s).toHaveLength(1);
    expect(h1s[0]).toHaveAccessibleName(TAGLINE);
    expect(h1s[0]).toHaveAttribute("tabindex", "-1");
  });

  it("shows the header, badge and both hero actions", async () => {
    await renderHome();
    expect(screen.getByText("Spectral Evidence")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "How it works" })).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Cases" })).toBeInTheDocument();
    expect(screen.getByText("Kubernetes incident forensics · Kiroween 2026")).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "Open the Grimstone case" })).toBeEnabled();
    expect(screen.getByRole("button", { name: "Browse cases" })).toBeEnabled();
  });

  it("opens the Grimstone case, the first match in home order (11.3)", async () => {
    const bundles = capturedBundles();
    const expected = pickGrimstone([...bundles].sort(drawerSort));
    expect(expected).not.toBeNull();
    expect(`${expected!.namespace} ${expected!.pod.name}`).toMatch(/grimstone|ravenbank/i);
    await renderHome(bundles);
    await userEvent.click(screen.getByRole("button", { name: "Open the Grimstone case" }));
    await waitFor(() => expect(window.location.hash).toBe(`#/incident/${expected!.bundleId}`));
  });

  it("falls back to the first case when none matches (11.3)", async () => {
    const bundles = capturedBundles().filter((b) => !/grimstone|ravenbank/i.test(`${b.namespace} ${b.pod.name}`));
    expect(bundles.length).toBeGreaterThan(0);
    const first = [...bundles].sort(drawerSort)[0]!;
    await renderHome(bundles);
    await userEvent.click(screen.getByRole("button", { name: "Open the Grimstone case" }));
    await waitFor(() => expect(window.location.hash).toBe(`#/incident/${first.bundleId}`));
  });
});

describe("HomeScreen scrolling (11.4)", () => {
  it.each([
    ["Browse cases", "The morgue"],
    ["Cases", "The morgue"],
    ["How it works", "How it works"],
  ])("%s scrolls to its section and focuses the heading without changing the hash", async (button, heading) => {
    await renderHome();
    const before = window.location.hash;
    await userEvent.click(screen.getByRole("button", { name: button }));
    expect(scrollIntoView).toHaveBeenCalledTimes(1);
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "smooth", block: "start" });
    // The How-it-works heading is visually hidden, so find it by id.
    const target = heading === "The morgue" ? screen.getByRole("heading", { level: 2, name: heading }) : document.getElementById("how-heading");
    expect(target).toHaveFocus();
    expect(window.location.hash).toBe(before);
  });

  it("scrolls without animation under reduced motion (11.10)", async () => {
    setReducedMotion(true);
    await renderHome();
    await userEvent.click(screen.getByRole("button", { name: "Browse cases" }));
    expect(scrollIntoView).toHaveBeenCalledWith({ behavior: "auto", block: "start" });
  });
});

describe("PreviewCard on the home page (4.6, 4.7)", () => {
  it("shows the featured case under its drawer number with real teaser lines", async () => {
    const bundles = capturedBundles();
    const sorted = [...bundles].sort(drawerSort);
    const g = pickGrimstone(sorted)!;
    render(<App loader={publicLoader(bundles)} />);
    await screen.findByText("Open a drawer to question the spirits");
    const card = screen.getByRole("article", { name: "Sample case preview" });
    expect(card).toHaveTextContent(`DRAWER ${String(sorted.indexOf(g) + 1).padStart(3, "0")}`);
    expect(card).toHaveTextContent(g.namespace);
    const list = await within(card).findByRole("list", { name: "Teaser lines" });
    expect(within(list).getAllByRole("listitem").length).toBeGreaterThan(0);
  });

  it("shows pod, namespace, verdict, first claim, level and teaser lines for the Grimstone case", async () => {
    const bundles = capturedBundles();
    const g = pickGrimstone([...bundles].sort(drawerSort))!;
    const full = publicAnswerIndex().find((e) => e.bundleId === g.bundleId && e.removedEvidenceId === null)!;
    const claim = headlineClaim(publicAnswer(full.file).answer.claims)!;
    const { container } = render(<App loader={publicLoader(bundles)} />);
    await screen.findByText("Open a drawer to question the spirits");
    const card = screen.getByRole("article", { name: "Sample case preview" });
    await waitFor(() => expect(container.querySelector(".preview__paper")).not.toBeNull());
    expect(card).toHaveTextContent(g.pod.name);
    expect(card).toHaveTextContent(g.namespace);
    expect(container.querySelector(".preview__verdict")).toHaveTextContent(full.verdict);
    expect(card).toHaveTextContent(claim.text);
    expect(container.querySelector(".preview__level")).toHaveTextContent(claim.level);
    const lines = within(within(card).getByRole("list", { name: "Teaser lines" })).getAllByRole("listitem");
    for (const li of lines) expect(li.textContent).toMatch(/^Burn E\d{3} → /);
  });

  it("says so when there is no case to compute from", async () => {
    render(<App loader={publicLoader([])} />);
    const card = await screen.findByRole("article", { name: "Sample case preview" });
    expect(within(card).getByText("No case loaded")).toBeInTheDocument();
    expect(within(card).getByText("The spirits could not compute a sample for this case.")).toBeInTheDocument();
  });
});

describe("pickGrimstone regression (18.3)", () => {
  it("selects the dd7bede6 bundle from the captured bundles in home order", () => {
    const g = pickGrimstone([...capturedBundles()].sort(drawerSort));
    expect(g?.bundleId.startsWith("dd7bede6")).toBe(true);
    expect(g?.trigger).toBe("container_terminated");
  });

  it("selects dd7bede6 whatever order the bundles arrive in", () => {
    const bundles = capturedBundles();
    for (const order of [bundles, [...bundles].reverse(), [...bundles].sort(drawerSort)]) {
      expect(pickGrimstone(order)?.bundleId.startsWith("dd7bede6")).toBe(true);
    }
  });
});

describe("HomeScreen case cards (11.6 to 11.8)", () => {
  it("renders one card per bundle with verdict, counts and collected time", async () => {
    const bundles = capturedBundles();
    const { container } = await renderHome(bundles);
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>("button.drawer"));
    expect(cards).toHaveLength(bundles.length);
    expect(screen.getByText(`${bundles.length} cases · pick a drawer`)).toBeInTheDocument();
    for (const b of bundles) {
      const card = cards.find((c) => c.textContent?.includes(b.pod.name));
      expect(card).toBeDefined();
      const stats = caseStats(b);
      const text = card!.textContent ?? "";
      expect(text).toContain(classifySafely(b).verdict);
      expect(text).toContain(`${b.namespace} · ${b.trigger}`);
      expect(text).toContain(`${stats.present} / ${stats.present + stats.missing}`);
      expect(text).toContain(`collected ${formatHm(b.collectedAt)} UTC`);
    }
  });

  it("marks the Grimstone pick as featured and numbers the cards in sort order", async () => {
    const bundles = capturedBundles();
    const sorted = [...bundles].sort(drawerSort);
    const g = pickGrimstone(sorted)!;
    const { container } = await renderHome(bundles);
    const cards = Array.from(container.querySelectorAll<HTMLButtonElement>("button.drawer"));
    sorted.forEach((b, i) => {
      const tag = `CASE ${String(i + 1).padStart(3, "0")}`;
      expect(cards[i]).toHaveTextContent(b.pod.name);
      expect(cards[i]!.querySelector(".drawer-tag")).toHaveTextContent(tag);
      const label = cards[i]!.querySelector(".drawer-featured");
      expect(cards[i]!.classList.contains("drawer--featured")).toBe(b === g);
      if (b === g) expect(label).toHaveTextContent("Featured · the Grimstone case");
      else expect(label).toBeNull();
    });
  });
});

describe("HomeScreen steps, footer and links (11.9)", () => {
  it("shows three steps in an ordered list and the footer", async () => {
    await renderHome();
    const list = screen.getByRole("list", { name: "How it works" });
    expect(list.tagName).toBe("OL");
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(screen.getByText("Open source · MIT · $0 to run")).toBeInTheDocument();
    expect(screen.getByText("Your evidence never leaves your machine")).toBeInTheDocument();
    expect(screen.getByText("Built with Kiro for Kiroween 2026")).toBeInTheDocument();
  });

  it("links to GitHub in a new tab with a safe rel", async () => {
    await renderHome();
    const link = screen.getByRole("link", { name: "GitHub" });
    expect(link).toHaveAttribute("href", GITHUB_URL);
    expect(link).toHaveAttribute("target", "_blank");
    expect(link.getAttribute("rel")?.split(/\s+/)).toEqual(expect.arrayContaining(["noopener", "noreferrer"]));
  });
});

describe("HomeScreen reduced motion (11.10)", () => {
  it("marks motion on by default and off under reduced motion", async () => {
    const { container, unmount } = await renderHome();
    expect(container.querySelector(".home")).toHaveAttribute("data-motion", "on");
    unmount();
    setReducedMotion(true);
    const second = await renderHome();
    expect(second.container.querySelector(".home")).toHaveAttribute("data-motion", "off");
  });
});
