import { cleanup, render, screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useState } from "react";
import { afterEach, describe, expect, it, vi } from "vitest";
import { FilterControl, type EvidenceFilter } from "./FilterControl.js";

afterEach(cleanup);

const counts = { all: 12, cited: 4, missing: 3 };

function Harness({ onChange }: { onChange?: (v: EvidenceFilter) => void }) {
  const [value, setValue] = useState<EvidenceFilter>("all");
  return (
    <FilterControl
      value={value}
      counts={counts}
      onChange={(v) => {
        setValue(v);
        onChange?.(v);
      }}
    />
  );
}

describe("FilterControl", () => {
  it("is a labelled group of three toggle buttons with All pressed by default", () => {
    render(<Harness />);
    const group = screen.getByRole("group", { name: "Filter" });
    expect(group).toBeInTheDocument();
    expect(screen.getByRole("button", { name: "All 12" })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: "Cited 4" })).toHaveAttribute("aria-pressed", "false");
    expect(screen.getByRole("button", { name: "Missing 3" })).toHaveAttribute("aria-pressed", "false");
  });

  it("shows the label and the count visibly, and the count is in the accessible name", () => {
    render(<Harness />);
    const cited = screen.getByRole("button", { name: "Cited 4" });
    expect(cited.firstChild?.textContent).toBe("Cited");
    expect(cited.querySelector(".filter-control__count")).toHaveTextContent("4");
    expect(cited.querySelector(".visually-hidden")).toBeNull();
  });

  it("presses one option at a time and reports the change", async () => {
    const onChange = vi.fn();
    render(<Harness onChange={onChange} />);
    await userEvent.click(screen.getByRole("button", { name: /^Cited/ }));
    expect(onChange).toHaveBeenLastCalledWith("cited");
    expect(screen.getByRole("button", { name: /^Cited/ })).toHaveAttribute("aria-pressed", "true");
    expect(screen.getByRole("button", { name: /^All/ })).toHaveAttribute("aria-pressed", "false");
  });

  it("works from the keyboard", async () => {
    render(<Harness />);
    screen.getByRole("button", { name: /^Missing/ }).focus();
    await userEvent.keyboard("{Enter}");
    expect(screen.getByRole("button", { name: /^Missing/ })).toHaveAttribute("aria-pressed", "true");
    await userEvent.keyboard(" ");
    expect(screen.getByRole("button", { name: /^Missing/ })).toHaveAttribute("aria-pressed", "true");
  });

  it("gives every option the hit-area class", () => {
    render(<Harness />);
    for (const b of screen.getAllByRole("button")) expect(b).toHaveClass("hit");
  });
});
