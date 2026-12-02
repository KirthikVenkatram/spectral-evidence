import { describe, expect, it } from "vitest";
import { InvestigationResult, Provenance } from "@spectral/schema";

const validProvenance = {
  model: "openai/gpt-oss-120b",
  providerHost: "api.groq.com",
  timestamp: "2026-01-02T03:04:05.000Z",
  attempts: 1,
  levelCapChanged: false,
};

const silentAnswer = {
  question: "Why did the pod die?",
  verdict: "SILENT",
  claims: [],
  cannotEstablish: ["previous_logs"],
  silent: true,
};

const validAnswer = {
  question: "Why did the pod die?",
  verdict: "OOM",
  claims: [
    {
      id: "C1",
      text: "The container was OOM killed.",
      level: "confirmed",
      citations: [{ evidenceId: "E001", quote: "OOMKilled" }],
    },
  ],
  cannotEstablish: [],
  silent: false,
};

describe("Provenance", () => {
  it("accepts a valid provenance", () => {
    expect(Provenance.safeParse(validProvenance).success).toBe(true);
  });

  it.each(["model", "providerHost", "timestamp", "attempts", "levelCapChanged"])(
    "rejects a provenance missing %s",
    (field) => {
      const { [field]: _omitted, ...rest } = validProvenance as Record<string, unknown>;
      expect(Provenance.safeParse(rest).success).toBe(false);
    },
  );

  it("rejects unknown fields (strict)", () => {
    expect(Provenance.safeParse({ ...validProvenance, apiKey: "x" }).success).toBe(false);
  });

  it("rejects empty model and providerHost", () => {
    expect(Provenance.safeParse({ ...validProvenance, model: "" }).success).toBe(false);
    expect(Provenance.safeParse({ ...validProvenance, providerHost: "" }).success).toBe(false);
  });

  it("rejects a non-boolean levelCapChanged", () => {
    expect(Provenance.safeParse({ ...validProvenance, levelCapChanged: "no" }).success).toBe(false);
  });

  describe("attempts", () => {
    it.each([1, 2])("accepts %i", (attempts) => {
      expect(Provenance.safeParse({ ...validProvenance, attempts }).success).toBe(true);
    });

    it.each([0, 3, -1, 1.5, "1", null])("rejects %j", (attempts) => {
      expect(Provenance.safeParse({ ...validProvenance, attempts }).success).toBe(false);
    });
  });

  describe("timestamp", () => {
    it.each(["2026-01-02T03:04:05Z", "2026-01-02T03:04:05.123Z"])("accepts ISO timestamp %s", (timestamp) => {
      expect(Provenance.safeParse({ ...validProvenance, timestamp }).success).toBe(true);
    });

    it.each(["", "yesterday", "2026-01-02", "2026-13-02T03:04:05Z", "2026-01-02 03:04:05", "1700000000"])(
      "rejects non-ISO timestamp %j",
      (timestamp) => {
        expect(Provenance.safeParse({ ...validProvenance, timestamp }).success).toBe(false);
      },
    );

    it("rejects a non-string timestamp", () => {
      expect(Provenance.safeParse({ ...validProvenance, timestamp: 1700000000000 }).success).toBe(false);
    });
  });
});

describe("InvestigationResult", () => {
  it("accepts a result with a normal answer", () => {
    const r = InvestigationResult.safeParse({ answer: validAnswer, provenance: validProvenance });
    expect(r.success).toBe(true);
  });

  it("accepts a Silent_Answer result with attempts 2 and levelCapChanged false", () => {
    const r = InvestigationResult.safeParse({
      answer: silentAnswer,
      provenance: { ...validProvenance, attempts: 2, levelCapChanged: false },
    });
    expect(r.success).toBe(true);
  });

  it("rejects a result missing provenance or answer", () => {
    expect(InvestigationResult.safeParse({ answer: validAnswer }).success).toBe(false);
    expect(InvestigationResult.safeParse({ provenance: validProvenance }).success).toBe(false);
  });

  it("rejects a silent answer that has claims", () => {
    const r = InvestigationResult.safeParse({
      answer: { ...validAnswer, silent: true },
      provenance: validProvenance,
    });
    expect(r.success).toBe(false);
  });

  it("rejects invalid provenance and extra top-level fields", () => {
    expect(
      InvestigationResult.safeParse({ answer: validAnswer, provenance: { ...validProvenance, attempts: 3 } }).success,
    ).toBe(false);
    expect(
      InvestigationResult.safeParse({ answer: validAnswer, provenance: validProvenance, extra: 1 }).success,
    ).toBe(false);
  });
});

describe("Provenance prompt trimming fields (Requirement 18.9 to 18.11)", () => {
  it("reads an older provenance without the fields as untrimmed", () => {
    const parsed = Provenance.parse(validProvenance);
    expect(parsed.promptTrimmed).toBe(false);
    expect(parsed.trimmedEvidenceIds).toEqual([]);
  });

  it("accepts trimmed IDs and rejects a malformed ID", () => {
    expect(
      Provenance.safeParse({ ...validProvenance, promptTrimmed: true, trimmedEvidenceIds: ["E003", "E010"] }).success,
    ).toBe(true);
    expect(Provenance.safeParse({ ...validProvenance, trimmedEvidenceIds: ["nope"] }).success).toBe(false);
    expect(Provenance.safeParse({ ...validProvenance, promptTrimmed: "yes" }).success).toBe(false);
  });
});

describe("Provenance quotesSnapped (Requirement 21.8)", () => {
  it("defaults to 0 for older files", () => {
    expect(Provenance.parse(validProvenance).quotesSnapped).toBe(0);
  });

  it("accepts a non-negative integer and rejects others", () => {
    expect(Provenance.safeParse({ ...validProvenance, quotesSnapped: 3 }).success).toBe(true);
    expect(Provenance.safeParse({ ...validProvenance, quotesSnapped: -1 }).success).toBe(false);
    expect(Provenance.safeParse({ ...validProvenance, quotesSnapped: 1.5 }).success).toBe(false);
  });
});
