import { describe, expect, it } from "vitest";
import { parseIso } from "./time.js";

describe("parseIso", () => {
  it("parses ISO 8601 UTC timestamps, with and without fractions", () => {
    expect(parseIso("2026-03-01T10:20:30Z")?.toISOString()).toBe("2026-03-01T10:20:30.000Z");
    expect(parseIso("2026-03-01T10:20:30.250Z")?.getTime()).toBe(Date.UTC(2026, 2, 1, 10, 20, 30, 250));
  });

  it.each([
    ["offset instead of Z", "2026-03-01T10:20:30+00:00"],
    ["non-UTC offset", "2026-03-01T10:20:30+05:30"],
    ["no zone", "2026-03-01T10:20:30"],
    ["date only", "2026-03-01"],
    ["space separator", "2026-03-01 10:20:30Z"],
    ["lowercase z", "2026-03-01T10:20:30z"],
    ["relative text", "5 minutes ago"],
    ["empty string", ""],
    ["leading whitespace", " 2026-03-01T10:20:30Z"],
    ["month 13", "2026-13-01T10:20:30Z"],
    ["hour 25", "2026-03-01T25:20:30Z"],
    ["calendar overflow", "2026-02-31T10:20:30Z"],
  ])("returns undefined for %s", (_label, value) => {
    expect(parseIso(value)).toBeUndefined();
  });

  it("returns undefined for null, undefined and non-string input", () => {
    expect(parseIso(null)).toBeUndefined();
    expect(parseIso(undefined)).toBeUndefined();
    expect(parseIso(123 as unknown as string)).toBeUndefined();
  });
});
