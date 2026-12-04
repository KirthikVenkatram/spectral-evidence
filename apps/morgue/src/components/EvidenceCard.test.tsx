import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { EvidenceItem } from "@spectral/schema";
import { afterEach, describe, expect, it } from "vitest";
import { EvidenceCard, PREVIEW_CHARS } from "./EvidenceCard.js";

afterEach(cleanup);

function makeItem(content: string): EvidenceItem {
  return {
    id: "E001",
    kind: "pod-log",
    source: "synthetic",
    capturedAt: "2026-01-01T00:00:00.000Z",
    timing: "at-incident",
    content,
  } as unknown as EvidenceItem;
}

const long = `${"a".repeat(PREVIEW_CHARS)}TAIL-MARKER`;

describe("EvidenceCard show full content (Req 8.10)", () => {
  it("expands in place with aria-expanded=true and label 'Show less', and collapse reverses it", async () => {
    const user = userEvent.setup();
    const { container } = render(<EvidenceCard item={makeItem(long)} />);
    const pre = container.querySelector(".evidence-card-content")!;
    const article = container.querySelector("article")!;
    let btn = screen.getByRole("button", { name: "Show full content" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(pre.textContent).toBe("a".repeat(PREVIEW_CHARS));

    await user.click(btn);
    btn = screen.getByRole("button", { name: "Show less" });
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(pre.textContent).toBe(long);
    expect(container.querySelector("article")).toBe(article);

    await user.click(btn);
    btn = screen.getByRole("button", { name: "Show full content" });
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(pre.textContent).toBe("a".repeat(PREVIEW_CHARS));
  });

  it.each([
    ["Enter", "{Enter}"],
    ["Space", " "],
  ])("toggles with the %s key", async (_name, key) => {
    const user = userEvent.setup();
    render(<EvidenceCard item={makeItem(long)} />);
    await user.tab();
    const btn = screen.getByRole("button", { name: "Show full content" });
    expect(document.activeElement).toBe(btn);
    await user.keyboard(key);
    expect(btn.getAttribute("aria-expanded")).toBe("true");
    expect(btn.textContent).toBe("Show less");
    await user.keyboard(key);
    expect(btn.getAttribute("aria-expanded")).toBe("false");
    expect(btn.textContent).toBe("Show full content");
  });

  it("shows no toggle when the content fits in the preview", () => {
    render(<EvidenceCard item={makeItem("short")} />);
    expect(screen.queryByRole("button", { name: /Show/ })).toBeNull();
  });
});
