import { describe, expect, it } from "vitest";
import * as api from "./index.js";
import { classify } from "./classify.js";
import { Findings } from "./findings.js";

describe("public export surface (Req 1.1, 1.3, 18.3)", () => {
  it("exports exactly classify and Findings at runtime", () => {
    expect(Object.keys(api).sort()).toEqual(["Findings", "classify"]);
  });

  it("re-exports the same classify function and Findings schema", () => {
    expect(api.classify).toBe(classify);
    expect(api.Findings).toBe(Findings);
    expect(typeof api.classify).toBe("function");
  });

  it("exposes Findings as a Zod schema whose type is also exported", () => {
    const value: api.Findings = { verdict: "UNKNOWN", claims: [], cannotEstablish: [] };
    expect(api.Findings.safeParse(value).success).toBe(true);
    expect(api.Findings.safeParse({ ...value, verdict: "BOGUS" }).success).toBe(false);
    expect(api.Findings.safeParse({ ...value, extra: 1 }).success).toBe(false);
  });
});
