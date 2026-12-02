// Test-only builders for synthetic secret-shaped values, assembled at runtime.
// Everything here is fake. Excluded from the build via src/testing/** in tsconfig.build.json.

const UPPER = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
const LOWER = "abcdefghijklmnopqrstuvwxyz0123456789";

/** A fake AWS access key ID: the standard prefix plus a generated 16-character suffix. */
export function fakeAwsKey(seed = 0): string {
  let suffix = "";
  for (let i = 0; i < 16; i++) suffix += UPPER[(seed + i) % UPPER.length];
  return ["AK", "IA", suffix].join("");
}

/** A fake assignment line for a credential-like key. Returns the line and the bare value. */
export function fakePasswordLine(value = ["fake", "value", "one"].join("-")): { line: string; value: string } {
  return { line: ["pass", "word"].join("") + "=" + value, value };
}

/** A fake LLM API key: a two-letter prefix, a label and a generated tail. */
export function fakeApiKey(label = "test"): string {
  let tail = "";
  for (let i = 0; i < 20; i++) tail += LOWER[(label.length * 7 + i * 5) % LOWER.length];
  return ["s", "k"].join("") + "-" + label + "-" + tail;
}
