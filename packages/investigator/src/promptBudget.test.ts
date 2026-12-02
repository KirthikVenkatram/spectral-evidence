import { readFileSync } from "node:fs";
import type { Findings } from "@spectral/classifier";
import { parseBundle, type Claim, type EvidenceBundle } from "@spectral/schema";
import { describe, expect, it } from "vitest";
import { buildPrompt } from "./prompt.js";
import { estimateTokens, fitPromptToBudget, STUB_TEXT } from "./promptBudget.js";

const fixtureUrl = new URL("../../../fixtures/captured/oom-ghost.json", import.meta.url);

function loadBundle(): EvidenceBundle {
  const parsed = parseBundle(JSON.parse(readFileSync(fixtureUrl, "utf8")));
  if (!parsed.success) throw new Error("fixture failed to parse");
  return parsed.data;
}

/** oom-ghost with the content of chosen items replaced. */
function bundleWith(contents: Record<string, string>): EvidenceBundle {
  const base = loadBundle();
  return {
    ...base,
    evidence: base.evidence.map((e) => (contents[e.id] !== undefined ? { ...e, content: contents[e.id]! } : e)),
  };
}

function lines(prefix: string, count: number): string {
  return Array.from({ length: count }, (_, i) => `${prefix}-${String(i).padStart(3, "0")} some log text here`).join("\n");
}

function claimCiting(...ids: string[]): Claim {
  return {
    id: "c1",
    level: "confirmed",
    text: "classifier claim",
    citations: ids.map((evidenceId) => ({ evidenceId, quote: "q" })),
  };
}

const question = "Why did the pod die?";
const findingsCiting = (...ids: string[]): Findings => ({
  verdict: "OOM",
  claims: ids.length === 0 ? [] : [claimCiting(...ids)],
  cannotEstablish: [],
});

describe("estimateTokens", () => {
  it("is the character count of all messages divided by 3, rounded up", () => {
    expect(estimateTokens([{ role: "system", content: "abc" }])).toBe(1);
    expect(
      estimateTokens([
        { role: "system", content: "abcd" },
        { role: "user", content: "efgh" },
      ]),
    ).toBe(3);
    expect(estimateTokens([])).toBe(0);
  });
});

describe("fitPromptToBudget", () => {
  const bigLog = lines("cur", 100);
  const prevLog = lines("prev", 100);

  it("returns the baseline prompt unchanged when it is within budget", () => {
    const bundle = bundleWith({ E002: bigLog, E003: prevLog });
    const findings = findingsCiting("E001");
    const baseline = buildPrompt({ bundle, findings, question });
    const fitted = fitPromptToBudget({ bundle, findings, question }, estimateTokens(baseline));
    expect(fitted.messages).toEqual(baseline);
    expect(fitted.trimmedEvidenceIds).toEqual([]);
    expect(fitted.overBudget).toBe(false);
  });

  it("cuts log tails first, keeps the last lines and leaves content of other items alone", () => {
    const bundle = bundleWith({ E002: bigLog, E003: prevLog });
    const findings = findingsCiting("E001");
    const baseline = estimateTokens(buildPrompt({ bundle, findings, question }));
    const budget = baseline - 400;
    const fitted = fitPromptToBudget({ bundle, findings, question }, budget);

    expect(fitted.overBudget).toBe(false);
    expect(fitted.estimatedTokens).toBeLessThanOrEqual(budget);
    expect(fitted.trimmedEvidenceIds).toEqual(["E002", "E003"]);
    const user = fitted.messages[1]!.content;
    expect(user).toContain("cur-099");
    expect(user).not.toContain("cur-000");
    expect(user).toMatch(/\[omitted \d+ lines \/ \d+ characters\]/);
    expect(user).not.toContain(STUB_TEXT);
    // The non-log items are untouched.
    for (const e of bundle.evidence.filter((x) => x.kind !== "current_logs" && x.kind !== "previous_logs")) {
      expect(user).toContain(e.content);
    }
  });

  it("stubs uncited items, largest first, and never touches a cited item", () => {
    const bundle = bundleWith({
      E001: "cited ".repeat(1500),
      E004: "alpha ".repeat(1200),
      E009: "bravo ".repeat(2400),
      E010: "charlie ".repeat(1800),
    });
    const findings = findingsCiting("E001");
    const baseline = estimateTokens(buildPrompt({ bundle, findings, question }));
    // Room for the cited item but not for everything: forces stubs, largest uncited first.
    const budget = baseline - 2500;
    const fitted = fitPromptToBudget({ bundle, findings, question }, budget);

    expect(fitted.overBudget).toBe(false);
    expect(fitted.estimatedTokens).toBeLessThanOrEqual(budget);
    const user = fitted.messages[1]!.content;
    expect(user).toContain(bundle.evidence.find((e) => e.id === "E001")!.content);
    expect(fitted.trimmedEvidenceIds).not.toContain("E001");
    // E009 is the largest uncited item, so it is stubbed first.
    expect(fitted.trimmedEvidenceIds).toContain("E009");
    expect(user).toContain(`[evidence id=E009 kind=pod_spec]\n${STUB_TEXT}`);
    // Every ID and kind stays visible.
    for (const e of bundle.evidence) expect(user).toContain(`[evidence id=${e.id} kind=${e.kind}]`);
    expect(fitted.messages[0]!.content).toContain("Do not quote or cite them");
  });

  it("does not add the stub sentence to the system message when nothing was stubbed", () => {
    const bundle = bundleWith({ E002: bigLog });
    const findings = findingsCiting("E001");
    const baseline = estimateTokens(buildPrompt({ bundle, findings, question }));
    const fitted = fitPromptToBudget({ bundle, findings, question }, baseline - 200);
    expect(fitted.messages[0]!.content).not.toContain("Do not quote or cite them");
  });

  it("reports overBudget and leaves cited items intact when only cited items are large", () => {
    const huge = "cited ".repeat(5000);
    const bundle = bundleWith({ E001: huge, E009: huge });
    const findings = findingsCiting("E001", "E009");
    const fitted = fitPromptToBudget({ bundle, findings, question }, 500);
    expect(fitted.overBudget).toBe(true);
    expect(fitted.messages[1]!.content).toContain(huge);
    expect(fitted.trimmedEvidenceIds).not.toContain("E001");
    expect(fitted.trimmedEvidenceIds).not.toContain("E009");
  });

  it("with no classifier claims, every item may be stubbed", () => {
    const bundle = bundleWith({ E009: "bravo ".repeat(2400) });
    const findings = findingsCiting();
    const fitted = fitPromptToBudget({ bundle, findings, question }, 1200);
    expect(fitted.trimmedEvidenceIds).toContain("E009");
  });

  it("counts reserved completion tokens against the budget", () => {
    const bundle = bundleWith({ E009: "bravo ".repeat(2400) });
    const findings = findingsCiting("E001");
    const baseline = estimateTokens(buildPrompt({ bundle, findings, question }));
    // The prompt alone fits, but prompt plus 1500 reserved tokens does not.
    const budget = baseline + 100;
    const without = fitPromptToBudget({ bundle, findings, question }, budget);
    expect(without.trimmedEvidenceIds).toEqual([]);

    const reserved = fitPromptToBudget({ bundle, findings, question }, budget, 1500);
    expect(reserved.trimmedEvidenceIds).toContain("E009");
    expect(reserved.overBudget).toBe(false);
    expect(reserved.estimatedTokens + 1500).toBeLessThanOrEqual(budget);
  });

  it("is over budget when the reservation alone exceeds the budget", () => {
    const fitted = fitPromptToBudget({ bundle: loadBundle(), findings: findingsCiting("E001"), question }, 1000, 1500);
    expect(fitted.overBudget).toBe(true);
  });

  it("does not mutate the bundle", () => {
    const bundle = bundleWith({ E002: bigLog, E009: "bravo ".repeat(2400) });
    const before = structuredClone(bundle);
    fitPromptToBudget({ bundle, findings: findingsCiting("E001"), question }, 300);
    expect(bundle).toEqual(before);
  });

  it("keeps the classifier claims, verdict and missing evidence in a trimmed prompt", () => {
    const bundle = bundleWith({ E009: "bravo ".repeat(2400) });
    const findings = findingsCiting("E001");
    const fitted = fitPromptToBudget({ bundle, findings, question }, 800);
    const user = fitted.messages[1]!.content;
    expect(user).toContain("Classifier claims:");
    expect(user).toContain("Classifier verdict: OOM");
    expect(user).toContain("Missing evidence:");
  });
});
