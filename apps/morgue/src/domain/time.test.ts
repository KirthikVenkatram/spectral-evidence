// @vitest-environment node
import { describe, expect, it } from "vitest";
import { asTime, formatHm, formatHms, isRecord, parseJson } from "./time.js";

describe("time helpers", () => {
  it("formats UTC hours and minutes", () => {
    expect(formatHm("2026-12-02T09:44:07Z")).toBe("09:44");
    expect(formatHms("2026-12-02T09:44:07Z")).toBe("09:44:07");
  });

  it("converts an offset time to UTC", () => {
    expect(formatHm("2026-12-02T11:44:07+02:00")).toBe("09:44");
  });

  it("returns the input when it is not a time", () => {
    expect(formatHm("not a time")).toBe("not a time");
    expect(formatHms("")).toBe("");
  });

  it("parses JSON without throwing", () => {
    expect(parseJson('{"a":1}')).toEqual({ a: 1 });
    expect(parseJson("{nope")).toBeUndefined();
  });

  it("recognises records and times", () => {
    expect(isRecord({})).toBe(true);
    expect(isRecord([])).toBe(false);
    expect(isRecord(null)).toBe(false);
    expect(asTime("2026-12-02T09:44:07Z")).toBe("2026-12-02T09:44:07Z");
    expect(asTime("nope")).toBeUndefined();
    expect(asTime(5)).toBeUndefined();
  });
});
