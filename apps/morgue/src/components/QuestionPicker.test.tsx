import { readFileSync } from "node:fs";
import { resolve } from "node:path";
import { cleanup, render, screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { NO_PRESET_TEXT, QuestionPicker } from "./QuestionPicker.js";

afterEach(cleanup);

const QUESTIONS = ["Why did the worker die?", "Was the node healthy?", "Was release v2.4.0 responsible?"];

function Harness({ onSelect }: { onSelect?: (q: string) => void }) {
  const [selected, setSelected] = useState<string | null>(QUESTIONS[0] ?? null);
  return (
    <QuestionPicker
      bundleId="b1"
      questions={QUESTIONS}
      selected={selected}
      onSelect={(q) => {
        setSelected(q);
        onSelect?.(q);
      }}
    />
  );
}

describe("QuestionPicker", () => {
  it("labels a read-only input that holds the selected question", () => {
    render(<Harness />);
    const input = screen.getByLabelText("Ask the spirits");
    expect(input).toHaveValue(QUESTIONS[0]);
    expect(input).toHaveAttribute("readonly");
    expect(input).toHaveAttribute("aria-readonly", "true");
    expect(input).toHaveAccessibleDescription(/only pre-computed questions/i);
  });

  it("offers every question as a radio chip in a fieldset, with the first selected", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: "Question the spirits" });
    const radios = within(group).getAllByRole("radio");
    expect(radios.map((r) => (r as HTMLInputElement).value)).toEqual(QUESTIONS);
    expect(radios.map((r) => (r as HTMLInputElement).checked)).toEqual([true, false, false]);
    expect(radios.map((r) => r.getAttribute("data-testid"))).toEqual(["question-0", "question-1", "question-2"]);
    expect(new Set(radios.map((r) => r.getAttribute("name")))).toEqual(new Set(["question-b1"]));
  });

  it("changes the selected question and the input from a chip", async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    await userEvent.click(screen.getByTestId("question-2"));
    expect(onSelect).toHaveBeenCalledWith(QUESTIONS[2]);
    expect(screen.getByLabelText("Ask the spirits")).toHaveValue(QUESTIONS[2]);
    expect(screen.getByTestId("question-2")).toBeChecked();
  });

  it("is operable with the arrow keys", async () => {
    render(<Harness />);
    screen.getByTestId("question-0").focus();
    await userEvent.keyboard("{ArrowDown}");
    expect(screen.getByTestId("question-1")).toBeChecked();
  });

  it("selects the focused chip with Enter", async () => {
    const onSelect = vi.fn();
    render(<Harness onSelect={onSelect} />);
    screen.getByTestId("question-2").focus();
    await userEvent.keyboard("{Enter}");
    expect(onSelect).toHaveBeenCalledWith(QUESTIONS[2]);
    expect(screen.getByLabelText("Ask the spirits")).toHaveValue(QUESTIONS[2]);
  });

  it("styles the selected chip with an amber outline, 44px targets and no legacy tokens", () => {
    const css = readFileSync(resolve(__dirname, "QuestionPicker.css"), "utf8");
    expect(css).toMatch(/\.question-picker__chip:has\(input:checked\)\s*{[^}]*border-color:\s*var\(--amber\)/);
    expect(css).toMatch(/\.question-picker__chip\s*{[^}]*min-height:\s*var\(--hit\)/);
    expect(css).not.toMatch(/var\(--(teal|violet|rose|blue|glass|text|text-2|text-3)\b/);
    expect(css).not.toMatch(/gradient/);
  });

  it("gives every chip the hit-area class", () => {
    render(<Harness />);
    for (const label of document.querySelectorAll(".question-picker__chip")) expect(label).toHaveClass("hit");
  });

  it("shows the no-preset text and no controls when there is no question", () => {
    render(<QuestionPicker bundleId="b1" questions={[]} selected={null} onSelect={vi.fn()} />);
    expect(screen.getByText(NO_PRESET_TEXT)).toBeInTheDocument();
    expect(screen.queryByRole("radio")).toBeNull();
    expect(screen.queryByRole("textbox")).toBeNull();
  });
});
