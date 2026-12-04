import { render, screen } from "@testing-library/react";
import { describe, expect, it } from "vitest";
import { CannotSeeList } from "./CannotSeeList.js";

describe("CannotSeeList", () => {
  it("shows the title, a decorative eye-off icon and one bullet per missing item", () => {
    const { container } = render(<CannotSeeList items={["previous logs", "node events"]} />);
    const heading = screen.getByRole("heading", { name: "The spirits can't see" });
    expect(heading).toBeTruthy();
    const icon = heading.querySelector("svg");
    expect(icon?.getAttribute("aria-hidden")).toBe("true");
    expect(container.querySelectorAll("li")).toHaveLength(2);
    expect(screen.getByText("previous logs")).toBeTruthy();
  });

  it("shows the fixed text when nothing is missing", () => {
    render(<CannotSeeList items={[]} />);
    expect(screen.getByText("The spirits cannot see: nothing recorded as missing")).toBeTruthy();
  });
});

describe("CannotSeeList wording", () => {
  it("says 'burned by you', never 'Evidence Challenge'", () => {
    render(<CannotSeeList items={["events: removed in Evidence Challenge"]} />);
    expect(screen.getByText("events: burned by you")).toBeInTheDocument();
    expect(document.body.textContent).not.toMatch(/Evidence Challenge/);
  });
});
