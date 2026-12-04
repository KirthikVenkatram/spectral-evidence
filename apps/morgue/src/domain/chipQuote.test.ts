import { describe, expect, it } from "vitest";
import { chipQuote } from "./chipQuote";

describe("chipQuote", () => {
  it("wraps a plain quote in curly quotes", () => {
    expect(chipQuote("OOMKilled")).toBe("\u201COOMKilled\u201D");
  });
  it("does not wrap a quote that already starts and ends with a double quote", () => {
    const q = '"changeCause": "release v2.4.0"';
    expect(chipQuote(q)).toBe(q);
  });
  it("treats curly double quotes the same way", () => {
    expect(chipQuote("\u201Cdone\u201D")).toBe("\u201Cdone\u201D");
  });
  it("still wraps a quote that only starts or only ends with a double quote, or is a lone quote mark", () => {
    expect(chipQuote('"changeCause')).toBe('\u201C"changeCause\u201D');
    expect(chipQuote('release v2.4.0"')).toBe('\u201Crelease v2.4.0"\u201D');
    expect(chipQuote('"')).toBe('\u201C"\u201D');
  });
});
