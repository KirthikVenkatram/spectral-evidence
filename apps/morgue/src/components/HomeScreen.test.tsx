import { readFileSync, readdirSync } from "node:fs";
import { dirname, join } from "node:path";
import { fileURLToPath } from "node:url";
import { act, cleanup, render, screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { parseBundle, type EvidenceBundle } from "@spectral/schema";
import { afterEach, beforeEach, describe, expect, it, vi } from "vitest";
import { App } from "../App.js";
import type { DataLoader } from "../data/loader.js";

// classify throws for the pod named in `throwingPod`, otherwise behaves normally (3.8).
const throwingPod = vi.hoisted(() => ({ name: null as string | null }));
vi.mock("@spectral/classifier", async (importOriginal) => {
  const actual = await importOriginal<typeof import("@spectral/classifier")>();
  return {
    ...actual,
    classify: (bundle: EvidenceBundle) => {
      if (bundle.pod.name === throwingPod.name) throw new Error("boom");
      return actual.classify(bundle);
    },
  };
});

const CAPTURED = join(dirname(fileURLToPath(import.meta.url)), "../../../../fixtures/captured");

function fixtures(): EvidenceBundle[] {
  return readdirSync(CAPTURED)
    .filter((f) => f.endsWith(".json"))
    .map((f) => {
      const result = parseBundle(JSON.parse(readFileSync(join(CAPTURED, f), "utf8")));
      if (!result.success) throw new Error(`fixture ${f} is invalid`);
      return result.data;
    });
}

function loaderFor(bundles: EvidenceBundle[]): DataLoader {
  return {
    loadBundles: async () => ({ bundles, rejected: [] }),
    loadAnswerIndex: async () => ({ ok: true, value: [] }),
    loadAnswer: async (file) => ({ ok: false, file, issues: ["unused"] }),
  };
}

function podByName(bundles: EvidenceBundle[], prefix: string): EvidenceBundle {
  const found = bundles.find((b) => b.pod.name.startsWith(prefix));
  if (!found) throw new Error(`no fixture ${prefix}`);
  return found;
}

beforeEach(() => {
  throwingPod.name = null;
  window.location.hash = "";
});

afterEach(() => {
  cleanup();
  window.location.hash = "";
});

describe("HomeScreen", () => {
  it("shows the tagline, the three-step strip and the instruction", async () => {
    render(<App loader={loaderFor(fixtures())} />);
    expect(
      await screen.findByRole("heading", { level: 1, name: "No spectral evidence. Only what the pod left behind." }),
    ).toBeInTheDocument();
    const steps = within(screen.getByRole("list", { name: "How it works" })).getAllByRole("listitem");
    expect(steps).toHaveLength(3);
    expect(screen.getAllByRole("heading", { level: 1 })).toHaveLength(1);
    expect(steps[0]).toHaveTextContent("I · 01Capture");
    expect(steps[1]).toHaveTextContent("II · 02Classify");
    expect(steps[2]).toHaveTextContent("III · 03Interrogate");
    expect(screen.getByText("Open a drawer to question the spirits")).toBeInTheDocument();
  });

  it("renders one drawer per bundle with pod, namespace, trigger and verdict text", async () => {
    const bundles = fixtures();
    render(<App loader={loaderFor(bundles)} />);
    await screen.findByText("Open a drawer to question the spirits");
    const drawers = screen.getAllByRole("button", { name: /Namespace/ });
    expect(drawers).toHaveLength(bundles.length);
    const oom = podByName(bundles, "oom-ghost");
    const drawer = screen.getByRole("button", { name: new RegExp(oom.pod.name) });
    expect(drawer).toHaveTextContent(oom.namespace);
    expect(drawer).toHaveTextContent(oom.trigger);
    expect(drawer).toHaveTextContent("OOM");
  });

  it.each([
    ["click", async (u: ReturnType<typeof userEvent.setup>) => u.click(screen.getByRole("button", { name: /oom-ghost/ }))],
    [
      "Enter",
      async (u: ReturnType<typeof userEvent.setup>) => {
        screen.getByRole("button", { name: /oom-ghost/ }).focus();
        await u.keyboard("{Enter}");
      },
    ],
    [
      "Space",
      async (u: ReturnType<typeof userEvent.setup>) => {
        screen.getByRole("button", { name: /oom-ghost/ }).focus();
        await u.keyboard(" ");
      },
    ],
  ])("opens the incident page when a drawer is activated by %s", async (_name, activate) => {
    const bundles = fixtures();
    const oom = podByName(bundles, "oom-ghost");
    render(<App loader={loaderFor(bundles)} />);
    await screen.findByText("Open a drawer to question the spirits");
    await activate(userEvent.setup());
    await waitFor(() => expect(window.location.hash).toBe(`#/incident/${oom.bundleId}`));
    const heading = await screen.findByRole("heading", { level: 1, name: new RegExp(oom.pod.name) });
    // 4.5: focus moves to the main heading after the route change.
    await waitFor(() => expect(heading).toHaveFocus());
    // 4.4: back link.
    const back = screen.getByRole("link", { name: /back to the morgue/i });
    expect(back).toHaveAttribute("href", "#/");
  });

  it("shows UNKNOWN and 'could not be classified' for a throwing bundle while others still render", async () => {
    const bundles = fixtures();
    throwingPod.name = "oom-ghost";
    render(<App loader={loaderFor(bundles)} />);
    await screen.findByText("Open a drawer to question the spirits");
    const bad = screen.getByRole("button", { name: /oom-ghost/ });
    expect(bad).toHaveTextContent("UNKNOWN");
    expect(bad).toHaveTextContent("could not be classified");
    const probe = screen.getByRole("button", { name: /probe-ghost/ });
    expect(probe).toHaveTextContent("PROBE");
    expect(probe).not.toHaveTextContent("could not be classified");
    expect(screen.getAllByRole("button", { name: /Namespace/ })).toHaveLength(bundles.length);
  });
});

describe("routing", () => {
  it("shows the same incident page when loaded on an incident URL (refresh)", async () => {
    const bundles = fixtures();
    const probe = podByName(bundles, "probe-ghost");
    window.location.hash = `#/incident/${probe.bundleId}`;
    render(<App loader={loaderFor(bundles)} />);
    expect(await screen.findByRole("heading", { level: 1, name: new RegExp(probe.pod.name) })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /back to the morgue/i })).toHaveAttribute("href", "#/");
  });

  it("shows 'No such incident' with a back link for an unknown bundle id", async () => {
    render(<App loader={loaderFor(fixtures())} />);
    await screen.findByText("Open a drawer to question the spirits");
    act(() => {
      window.location.hash = "#/incident/does-not-exist";
    });
    const heading = await screen.findByRole("heading", { name: "No such incident" });
    await waitFor(() => expect(heading).toHaveFocus());
    expect(screen.getByRole("link", { name: /back to the morgue/i })).toHaveAttribute("href", "#/");
  });

  it("moves focus to the home heading when the back link is followed", async () => {
    const bundles = fixtures();
    const oom = podByName(bundles, "oom-ghost");
    window.location.hash = `#/incident/${oom.bundleId}`;
    render(<App loader={loaderFor(bundles)} />);
    await screen.findByRole("heading", { level: 1, name: new RegExp(oom.pod.name) });
    await userEvent.click(screen.getByRole("link", { name: /back to the morgue/i }));
    const home = await screen.findByRole("heading", { level: 1, name: "No spectral evidence. Only what the pod left behind." });
    await waitFor(() => expect(home).toHaveFocus());
    expect(window.location.hash).toBe("#/");
  });
});
