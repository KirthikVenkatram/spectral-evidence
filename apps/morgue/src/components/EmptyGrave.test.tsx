import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { BurnedGrave, BURNED_TEXT, EmptyGrave } from "./EmptyGrave.js";

afterEach(cleanup);

describe("Gone list rows", () => {
  it("renders a burned item with its id, reason and an ember 'burned' tag", () => {
    render(<ul><BurnedGrave id="E006" name="Events" /></ul>);
    const row = screen.getByRole("listitem");
    expect(row).toHaveAttribute("data-burned-id", "E006");
    expect(row).toHaveTextContent("E006");
    expect(row).toHaveTextContent(BURNED_TEXT);
    expect(BURNED_TEXT).toBe("burned by you · ask again to see what changes");
    expect(row.querySelector('.toe-tag[data-tone="ember"]')).toHaveTextContent("burned");
  });

  it("renders a missing record with its reason and a plain 'missing' tag", () => {
    render(<ul><EmptyGrave record={{ kind: "previous_logs", reason: "container produced no output" }} /></ul>);
    const row = screen.getByRole("listitem");
    expect(row).toHaveTextContent("previous_logs");
    expect(row).toHaveTextContent("container produced no output");
    expect(row.querySelector('.toe-tag[data-tone="plain"]')).toHaveTextContent("missing");
    expect(row).not.toHaveAttribute("data-burned-id");
  });
});
