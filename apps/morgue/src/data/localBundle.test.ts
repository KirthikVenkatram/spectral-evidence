import fc from "fast-check";
import { describe, expect, it } from "vitest";
import { bundleByPod } from "../testing/fixtures.js";
import { checkFile, LIMIT_BYTES, MESSAGES, validateText } from "./localBundle.js";
import { readLocalFile } from "./readFile.js";

const grimstone = () => bundleByPod("payments-worker-744897fb67-rqszf");
const json = (v: unknown) => JSON.stringify(v);

describe("checkFile", () => {
  it("accepts .json in any case and rejects other names", () => {
    expect(checkFile({ name: "a.json", size: 1 })).toBeNull();
    expect(checkFile({ name: "A.JSON", size: 1 })).toBeNull();
    expect(checkFile({ name: "a.txt", size: 1 })).toBe(MESSAGES.notJson);
    expect(checkFile({ name: "json", size: 1 })).toBe(MESSAGES.notJson);
  });

  it("allows exactly 5 MiB and rejects one byte more", () => {
    expect(checkFile({ name: "a.json", size: LIMIT_BYTES })).toBeNull();
    expect(checkFile({ name: "a.json", size: LIMIT_BYTES + 1 })).toBe(MESSAGES.tooLarge);
  });

  it("reports the type before the size", () => {
    expect(checkFile({ name: "a.txt", size: LIMIT_BYTES + 1 })).toBe(MESSAGES.notJson);
  });
});

describe("validateText", () => {
  it("opens a valid captured bundle", () => {
    const result = validateText(json(grimstone()));
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.bundle.pod.name).toMatch(/^payments-worker/);
  });

  it("says when the text is not JSON", () => {
    expect(validateText("{ nope")).toEqual({ ok: false, message: MESSAGES.invalidJson });
  });

  it("names the first schema problem path", () => {
    const { evidence: _evidence, ...rest } = grimstone();
    const result = validateText(json(rest));
    expect(result.ok).toBe(false);
    if (!result.ok) {
      expect(result.message).toMatch(/^That is not a Spectral Evidence bundle\. First problem: evidence: /);
    }
  });

  it("says 'the top level' for an empty path", () => {
    const result = validateText("42");
    expect(result).toEqual({
      ok: false,
      message: expect.stringContaining("First problem: the top level: "),
    });
  });

  it("detects evidence edited after capture", () => {
    const b = grimstone();
    const first = b.evidence[0]!;
    const edited = { ...b, evidence: [{ ...first, content: `${first.content} edited` }, ...b.evidence.slice(1)] };
    const result = validateText(json(edited));
    expect(result).toEqual({
      ok: false,
      message: `This bundle's manifest does not match its evidence. The evidence was edited after capture. First mismatch: ${first.id} (hash_mismatch).`,
    });
  });

  it("clips a very long path", () => {
    const b = { ...grimstone(), [`k${"x".repeat(400)}`]: 1, evidence: "x" };
    const result = validateText(json(b));
    expect(result.ok).toBe(false);
    if (!result.ok) expect(result.message.length).toBeLessThan(400);
  });

  it("never throws and returns a message or a bundle for any text", () => {
    fc.assert(
      fc.property(fc.oneof(fc.string(), fc.json()), (text) => {
        const result = validateText(text);
        if (result.ok) expect(result.bundle.bundleId).toBeTruthy();
        else expect(result.message.length).toBeGreaterThan(0);
      }),
      { numRuns: 200 },
    );
  });
});

describe("readLocalFile", () => {
  it("reads and validates a file", async () => {
    const file = new File([json(grimstone())], "bundle.json", { type: "application/json" });
    expect((await readLocalFile(file)).ok).toBe(true);
  });

  it("does not read a wrong type or an oversize file", async () => {
    const text = new File(["{}"], "bundle.txt");
    expect(await readLocalFile(text)).toEqual({ ok: false, message: MESSAGES.notJson });
    const big = new File([new Uint8Array(LIMIT_BYTES + 1)], "big.json");
    expect(await readLocalFile(big)).toEqual({ ok: false, message: MESSAGES.tooLarge });
  });

  it("reports a read error", async () => {
    const file = new File(["{}"], "a.json");
    const original = FileReader.prototype.readAsText;
    FileReader.prototype.readAsText = function (this: FileReader) {
      queueMicrotask(() => this.onerror?.(new ProgressEvent("error") as ProgressEvent<FileReader>));
    };
    try {
      expect(await readLocalFile(file)).toEqual({ ok: false, message: MESSAGES.unreadable });
    } finally {
      FileReader.prototype.readAsText = original;
    }
  });
});
