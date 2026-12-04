import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { ToeTag } from "./ToeTag.js";

afterEach(cleanup);

describe("ToeTag", () => {
  it.each(["ember", "mint", "plain"] as const)("renders the %s tone", (tone) => {
    render(<ToeTag tone={tone}>label</ToeTag>);
    const el = screen.getByText("label");
    expect(el).toHaveClass("toe-tag", `toe-tag--${tone}`);
    expect(el).toHaveAttribute("data-tone", tone);
  });

  it("applies rotate as a transform and omits it by default", () => {
    const { rerender } = render(
      <ToeTag tone="plain" rotate={-3}>
        label
      </ToeTag>,
    );
    expect(screen.getByText("label").style.transform).toBe("rotate(-3deg)");
    rerender(<ToeTag tone="plain">label</ToeTag>);
    expect(screen.getByText("label").style.transform).toBe("");
  });

  it("renders children and is not a Control", () => {
    render(
      <ToeTag tone="mint">
        <b>3</b> evidence
      </ToeTag>,
    );
    expect(screen.getByText("3").tagName).toBe("B");
    const root = screen.getByText("evidence", { exact: false });
    expect(root).not.toHaveAttribute("tabindex");
    expect(root.closest("a, button")).toBeNull();
  });
});
