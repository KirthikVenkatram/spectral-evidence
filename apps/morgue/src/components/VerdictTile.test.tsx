import { cleanup, render, screen } from "@testing-library/react";
import { afterEach, describe, expect, it } from "vitest";
import { classifySafely } from "../domain/liveVerdict.js";
import { verdictClaim } from "../domain/verdictClaim.js";
import { bundleByPod } from "../testing/fixtures.js";
import { VerdictTile } from "./VerdictTile.js";

afterEach(cleanup);

const worker = bundleByPod("payments-worker-744897fb67-rqszf");
const deleted = bundleByPod("payments-worker-744897fb67-p29tq");

describe("VerdictTile", () => {
  it("shows the classifier verdict, level and evidence id, and no LLM claim (Req 18.1)", () => {
    render(<VerdictTile bundle={worker} />);
    const findings = classifySafely(worker);
    const claim = verdictClaim(findings.verdict, findings.claims);
    const id = claim?.citations[0]?.evidenceId;
    expect(claim).toBeDefined();
    expect(id).toBeDefined();
    const tile = screen.getByTestId("verdict-tile");
    expect(tile.textContent).toContain("Rules verdict");
    expect(tile.textContent).toContain(findings.verdict);
    expect(tile.textContent).toContain(`${claim?.level} · ${id}`);
    // The tile takes only the bundle: nothing else can reach it.
    expect(tile.textContent).not.toMatch(/rules only/i);
  });

  it("reads 'DELETED · from trigger pod_deleted' for a trigger-only bundle", () => {
    render(<VerdictTile bundle={deleted} />);
    expect(screen.getByTestId("verdict-tile").textContent).toContain("DELETED · from trigger pod_deleted");
  });
});
