import { describe, expect, it } from "vitest";
import { fakeAwsKey, fakeJwt, fakePemPrivateKey } from "./fake-secrets.js";
import { REDACTION_RULES_VERSION, redact, redactJsonStrings } from "./redact.js";

// All values below are synthetic and built at runtime.
const AWS = fakeAwsKey(3);
const JWT = fakeJwt();
const PEM = fakePemPrivateKey();

describe("redact", () => {
  it("exposes a non-empty rules version", () => {
    expect(REDACTION_RULES_VERSION.length).toBeGreaterThan(0);
  });

  it("redacts an AWS access key ID", () => {
    const r = redact(`key ${AWS} used`);
    expect(r).toEqual({ text: "key [REDACTED:aws_access_key] used", count: 1 });
  });

  it("redacts a bearer token", () => {
    const r = redact("Authorization: Bearer abc123.def-456_xyz");
    expect(r).toEqual({ text: "Authorization: Bearer [REDACTED:bearer_token]", count: 1 });
  });

  it("redacts a JWT", () => {
    const r = redact(`jwt=${JWT}`.replace("jwt=", "session "));
    expect(r).toEqual({ text: "session [REDACTED:jwt]", count: 1 });
  });

  it("redacts an assignment value and keeps the key", () => {
    const r = redact("connecting with password=hunter2 now");
    expect(r).toEqual({ text: "connecting with password=[REDACTED:credential_assignment] now", count: 1 });
  });

  it("redacts a PEM private key block", () => {
    const r = redact(`before\n${PEM}\nafter`);
    expect(r).toEqual({ text: "before\n[REDACTED:pem_private_key]\nafter", count: 1 });
  });

  it("returns text unchanged with count 0 when nothing matches", () => {
    const text = "container exited with code 137 (OOMKilled)";
    expect(redact(text)).toEqual({ text, count: 0 });
  });

  it("counts one per replacement across rules", () => {
    const r = redact(`${AWS} and ${AWS}, token=abc, api_key=def`);
    expect(r.count).toBe(4);
    expect(r.text).not.toContain(AWS);
  });

  it("is idempotent", () => {
    const first = redact(`${AWS} Bearer tok123 ${JWT} secret=s3 ${PEM}`);
    const second = redact(first.text);
    expect(second).toEqual({ text: first.text, count: 0 });
  });
});

describe("redactJsonStrings", () => {
  it("redacts a PEM block with newlines inside a string value", () => {
    const r = redactJsonStrings({ env: [{ name: "KEY", value: `x\n${PEM}\ny` }] });
    expect(r).toEqual({
      value: { env: [{ name: "KEY", value: "x\n[REDACTED:pem_private_key]\ny" }] },
      count: 1,
    });
    expect(() => JSON.parse(JSON.stringify(r.value))).not.toThrow();
  });

  it("redacts a secret adjacent to a closing quote or backslash and keeps JSON valid", () => {
    const input = { a: 'say "password=hunter2"', b: "path\\token=abc\\", c: `${AWS}"` };
    const r = redactJsonStrings(input);
    expect(r.count).toBe(3);
    expect(r.value).toEqual({
      a: 'say "password=[REDACTED:credential_assignment]"',
      // The backslash is part of the secret value, so it is redacted with it.
      b: "path\\token=[REDACTED:credential_assignment]",
      c: '[REDACTED:aws_access_key]"',
    });
    expect(JSON.parse(JSON.stringify(r.value))).toEqual(r.value);
  });

  it("leaves a secret-looking object key unchanged", () => {
    const key = `password=${AWS}`;
    const r = redactJsonStrings({ [key]: "plain", nested: { [AWS]: 1 } });
    expect(r).toEqual({ value: { [key]: "plain", nested: { [AWS]: 1 } }, count: 0 });
  });

  it("sums counts and passes through non-strings", () => {
    const r = redactJsonStrings([`${AWS}`, 5, null, true, { x: "token=a", y: ["secret=b"] }]);
    expect(r.count).toBe(3);
    expect(r.value).toEqual([
      "[REDACTED:aws_access_key]",
      5,
      null,
      true,
      { x: "token=[REDACTED:credential_assignment]", y: ["secret=[REDACTED:credential_assignment]"] },
    ]);
  });
});
