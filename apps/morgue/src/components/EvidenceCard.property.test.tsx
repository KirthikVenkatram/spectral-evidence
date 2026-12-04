import { cleanup, fireEvent, render } from "@testing-library/react";
import type { EvidenceItem } from "@spectral/schema";
import fc from "fast-check";
import { afterEach, describe, expect, it } from "vitest";
import { EvidenceCard } from "./EvidenceCard.js";

afterEach(cleanup);

const markupFragments = [
  "<",
  ">",
  "&",
  "&amp;",
  "&lt;b&gt;",
  "<script>alert(1)</script>",
  "<img src=x onerror=alert(1)>",
  "<img onerror=alert(1)>",
  "</pre>",
  "<mark>x</mark>",
  "<b>bold</b>",
  "\n",
];

const contentArb = fc
  .array(fc.oneof(fc.constantFrom(...markupFragments), fc.string({ maxLength: 40 })), { maxLength: 60 })
  .map((parts) => parts.join(""));

function makeItem(content: string): EvidenceItem {
  return {
    id: "E001",
    kind: "pod-spec",
    source: "synthetic",
    capturedAt: "2026-01-01T00:00:00.000Z",
    timing: "at-incident",
    content,
  } as unknown as EvidenceItem;
}

describe("EvidenceCard paper card", () => {
  it("is a paper card with a pin, id, kind, cited list and burn button named with the id", () => {
    const { container, getByRole } = render(
      <EvidenceCard item={makeItem("alpha OOMKilled omega")} citedBy={["a1", "a3"]} citedQuotes={["OOMKilled"]} onBurn={() => {}} />,
    );
    const card = container.querySelector("article.evidence-card");
    expect(card?.classList.contains("paper")).toBe(true);
    expect(card?.querySelector(".evidence-card-pin")?.getAttribute("aria-hidden")).toBe("true");
    expect(card?.querySelector(".evidence-card-id")?.textContent).toBe("E001");
    expect(card?.querySelector(".evidence-card-badge")?.textContent).toBe("cited · a1 a3");
    expect(getByRole("button", { name: /Burn and ask again, evidence E001/ })).toBeTruthy();
  });

  it("keeps exact quote positions and styles unselected cited quotes separately from <mark>", () => {
    const content = "alpha OOMKilled omega";
    const { container } = render(<EvidenceCard item={makeItem(content)} citedQuotes={["OOMKilled"]} />);
    const pre = container.querySelector(".evidence-card-content")!;
    expect(pre.textContent).toBe(content);
    expect(pre.querySelector("mark")).toBeNull();
    const span = pre.querySelector(".quote-cited")!;
    expect(span.textContent).toBe("OOMKilled");
    expect(content.indexOf(span.textContent!)).toBe(6);
  });
});

describe("EvidenceCard content rendering", () => {
  // Feature: morgue-ui, Property 8: Evidence content is never interpreted as markup
  // **Validates: Requirements 6.5, 6.8**
  it("renders expanded content as exact text with no elements created from it (except <mark>)", () => {
    fc.assert(
      fc.property(
        contentArb,
        fc.nat(),
        fc.nat(),
        fc.boolean(),
        (content, a, b, withQuote) => {
          cleanup();
          let quotes: string[] | undefined;
          if (withQuote && content.length > 0) {
            const start = a % content.length;
            const end = start + 1 + (b % (content.length - start));
            quotes = [content.slice(start, end)];
          }
          const { container } = render(<EvidenceCard item={makeItem(content)} quotes={quotes} />);
          const toggle = container.querySelector<HTMLButtonElement>("button.evidence-card-toggle");
          if (toggle && toggle.getAttribute("aria-expanded") === "false") fireEvent.click(toggle);

          const el = container.querySelector(".evidence-card-content");
          expect(el).not.toBeNull();
          expect(el!.textContent).toBe(content);
          for (const child of Array.from(el!.querySelectorAll("*"))) {
            expect(child.tagName).toBe("MARK");
            expect(child.children.length).toBe(0);
          }
          // Without cited quotes there must be no element children at all.
          if (!quotes) expect(el!.children.length).toBe(0);
          cleanup();
        },
      ),
      { numRuns: 200 },
    );
  });
});
