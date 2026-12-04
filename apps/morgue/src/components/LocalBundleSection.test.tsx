import { act, cleanup, fireEvent, render, screen, waitFor } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { afterEach, describe, expect, it, vi } from "vitest";
import { LocalStoreProvider } from "../data/LocalStore.js";
import { MESSAGES } from "../data/localBundle.js";
import { bundleByPod } from "../testing/fixtures.js";
import { HomeHeader } from "./HomeHeader.js";
import {
  COLLECT_COMMAND,
  COLLECT_NOTE,
  COPY_FAILED_TEXT,
  LocalBundleSection,
  PRIVACY_TEXT,
} from "./LocalBundleSection.js";

afterEach(() => {
  cleanup();
  window.location.hash = "";
  vi.restoreAllMocks();
});

function setup() {
  return render(
    <LocalStoreProvider>
      <LocalBundleSection />
    </LocalStoreProvider>,
  );
}

const filesData = (files: File[]) => ({ dataTransfer: { types: ["Files"], files } });
const zone = () => screen.getByRole("group", { name: "Drop a bundle here" });
const statusRegion = () => document.querySelector<HTMLElement>(".local__status")!;

describe("LocalBundleSection content", () => {
  it("shows the heading, steps, command, privacy line and an accessibly named drop zone", () => {
    setup();
    expect(screen.getByRole("heading", { level: 2, name: "Open your own bundle" })).toBeInTheDocument();
    expect(zone()).toBeInTheDocument();
    expect(screen.getByText("Drop a bundle here")).toBeInTheDocument();
    const steps = screen.getAllByRole("listitem");
    expect(steps).toHaveLength(3);
    expect(steps[0]).toHaveTextContent("Run this on your machine (read-only, uses your kubeconfig):");
    expect(steps[1]).toHaveTextContent("drop the JSON here");
    expect(steps[2]).toHaveTextContent("burn evidence and watch the verdict move");
    const command = screen.getByTestId("collect-command");
    expect(command.tagName).toBe("CODE");
    expect(command.textContent).toBe(COLLECT_COMMAND);
    expect(screen.getByText(COLLECT_NOTE)).toBeInTheDocument();
    expect(screen.getByText("A .json file written by the collector, up to 5 MB.")).toBeInTheDocument();
    expect(screen.queryByText(/spectral collect/)).toBeNull();
    expect(screen.getByText(PRIVACY_TEXT)).toBeInTheDocument();
  });

  it("offers a .json file input", () => {
    setup();
    const input = screen.getByTestId("local-file-input");
    expect(input).toHaveAttribute("type", "file");
    expect(input).toHaveAttribute("accept", ".json");
  });
});

describe("collect command", () => {
  it("is three lines that work from a fresh clone", () => {
    expect(COLLECT_COMMAND.split("\n")).toEqual([
      "git clone https://github.com/KirthikVenkatram/spectral-evidence && cd spectral-evidence",
      "pnpm install && pnpm -r build",
      "node packages/collector/dist/bin.js collect --context <ctx> --namespace <ns> --pod <pod>",
    ]);
    expect(COLLECT_NOTE).toBe("Needs Node 22 and pnpm (corepack enable). Read-only: uses your current kubeconfig.");
  });
});

describe("keyboard", () => {
  it("reaches Choose file with Tab and opens the picker with Enter and Space", async () => {
    setup();
    const input = screen.getByTestId("local-file-input") as HTMLInputElement;
    const click = vi.spyOn(input, "click").mockImplementation(() => {});
    await userEvent.tab();
    const button = screen.getByRole("button", { name: "Choose file" });
    expect(button).toHaveFocus();
    await userEvent.keyboard("{Enter}");
    await userEvent.keyboard(" ");
    expect(click).toHaveBeenCalledTimes(2);
  });
});

describe("drag state", () => {
  it("turns amber and reads 'Release to open' while a file is over, and resets on leave", () => {
    setup();
    expect(zone()).toHaveAttribute("data-over", "false");
    fireEvent.dragEnter(zone(), filesData([]));
    expect(zone()).toHaveAttribute("data-over", "true");
    expect(screen.getByText("Release to open")).toBeInTheDocument();
    fireEvent.dragLeave(zone(), filesData([]));
    expect(zone()).toHaveAttribute("data-over", "false");
    expect(screen.getByText("Drop a bundle here")).toBeInTheDocument();
  });

  it("ignores drags that carry no files", () => {
    setup();
    fireEvent.dragEnter(zone(), { dataTransfer: { types: ["text/plain"], files: [] } });
    expect(zone()).toHaveAttribute("data-over", "false");
  });

  it("stops the browser from navigating to a dropped file", () => {
    setup();
    const notCancelled = fireEvent.drop(zone(), filesData([]));
    expect(notCancelled).toBe(false);
  });
});

describe("status region", () => {
  it("is polite, present before any message, and carries the message for a bad drop", async () => {
    setup();
    expect(statusRegion()).toHaveAttribute("aria-live", "polite");
    expect(statusRegion()).toHaveAttribute("role", "status");
    expect(statusRegion()).toHaveTextContent("");
    fireEvent.drop(zone(), filesData([new File(["{}"], "notes.txt")]));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(MESSAGES.notJson));
    expect(window.location.hash).not.toMatch(/local/);
  });

  it("says to drop one file at a time", async () => {
    setup();
    fireEvent.drop(zone(), filesData([new File(["{}"], "a.json"), new File(["{}"], "b.json")]));
    await waitFor(() => expect(statusRegion()).toHaveTextContent(MESSAGES.severalFiles));
  });

  it("opens the local route for a valid bundle", async () => {
    setup();
    const bundle = bundleByPod("payments-worker-744897fb67-rqszf");
    fireEvent.drop(zone(), filesData([new File([JSON.stringify(bundle)], "b.json")]));
    await waitFor(() => expect(window.location.hash).toBe(`#/local/${encodeURIComponent(bundle.bundleId)}`));
  });
});

describe("copy", () => {
  it("copies the command and announces it", async () => {
    const writeText = vi.fn().mockResolvedValue(undefined);
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });
    expect(writeText).toHaveBeenCalledWith(COLLECT_COMMAND);
    expect(screen.getByText("Copied")).toHaveAttribute("aria-live", "polite");
  });

  it("falls back to 'select and copy' when the clipboard fails", async () => {
    const writeText = vi.fn().mockRejectedValue(new Error("denied"));
    Object.defineProperty(navigator, "clipboard", { value: { writeText }, configurable: true });
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });
    expect(screen.getByText(COPY_FAILED_TEXT)).toBeInTheDocument();
  });

  it("falls back when there is no clipboard API", async () => {
    Object.defineProperty(navigator, "clipboard", { value: undefined, configurable: true });
    setup();
    await act(async () => {
      fireEvent.click(screen.getByRole("button", { name: "Copy" }));
    });
    expect(screen.getByText(COPY_FAILED_TEXT)).toBeInTheDocument();
  });
});

describe("HomeHeader nav", () => {
  it("shows 'Your bundle' only when a handler is given, and calls it", async () => {
    const { rerender } = render(<HomeHeader onScrollToHow={() => {}} onScrollToCases={() => {}} />);
    expect(screen.queryByRole("button", { name: "Your bundle" })).toBeNull();
    const onLocal = vi.fn();
    rerender(<HomeHeader onScrollToHow={() => {}} onScrollToCases={() => {}} onScrollToLocal={onLocal} />);
    await userEvent.click(screen.getByRole("button", { name: "Your bundle" }));
    expect(onLocal).toHaveBeenCalledOnce();
  });
});
