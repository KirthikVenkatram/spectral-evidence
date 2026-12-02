// Test-only builders for synthetic secret-shaped values.
// Values are assembled at runtime so no source file contains a complete secret-shaped literal.
// Everything here is fake: a rotating alphabet suffix, filler payloads and a filler signature.

const b64url = (value: string): string => Buffer.from(value, "utf8").toString("base64url");

/** A fake AWS access key ID: "AKIA" plus a generated 16-character uppercase suffix. */
export function fakeAwsKey(seed = 0): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  let suffix = "";
  for (let i = 0; i < 16; i++) suffix += alphabet[(seed + i) % alphabet.length];
  return "AKIA" + suffix;
}

/** A fake JWT: base64url-encoded fake header and payload, plus a fake signature. */
export function fakeJwt(subject = "fake-subject"): string {
  const header = b64url(JSON.stringify({ alg: "HS256", typ: "JWT" }));
  const payload = b64url(JSON.stringify({ sub: subject }));
  return [header, payload, b64url("fake-signature")].join(".");
}

/** A fake PEM private key block with a filler body. */
export function fakePemPrivateKey(): string {
  const dashes = "-".repeat(5);
  const label = ["RSA", "PRIVATE", "KEY"].join(" ");
  const body = [b64url("fake-line-one"), b64url("fake-line-two")].join("\n");
  return `${dashes}BEGIN ${label}${dashes}\n${body}\n${dashes}END ${label}${dashes}`;
}
