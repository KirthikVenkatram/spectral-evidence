// fast-check generators for collector tests. Test-only, synthetic data.
// Patterns follow packages/schema/src/arbitraries.ts.
import fc from "fast-check";
import type { CoreV1Event, V1Pod } from "./kubeClient.js";
import { buildEvent } from "./test-helpers.js";

type V1ContainerStatus = NonNullable<NonNullable<V1Pod["status"]>["containerStatuses"]>[number];

const label = fc.stringMatching(/^[a-z][a-z0-9-]{0,11}$/);

const date = fc.date({
  min: new Date("2020-01-01T00:00:00Z"),
  max: new Date("2030-01-01T00:00:00Z"),
  noInvalidDate: true,
});

/** Container statuses: running, waiting (with reason and message), terminated, or no state at all. */
export const containerStatusArb: fc.Arbitrary<V1ContainerStatus> = fc
  .record({
    name: label,
    restartCount: fc.nat(20),
    kind: fc.constantFrom("running", "waiting", "terminated", "none"),
    reason: fc.constantFrom("ImagePullBackOff", "ErrImagePull", "CrashLoopBackOff", "OOMKilled", "Error"),
    message: fc.string({ unit: "grapheme", maxLength: 30 }),
    exitCode: fc.integer({ min: 0, max: 255 }),
    startedAt: date,
    finishedAt: date,
    withLast: fc.boolean(),
  })
  .map((r): V1ContainerStatus => {
    const terminated = { exitCode: r.exitCode, reason: r.reason, startedAt: r.startedAt, finishedAt: r.finishedAt };
    const base: V1ContainerStatus = {
      name: r.name,
      image: "synthetic:latest",
      imageID: "",
      ready: r.kind === "running",
      restartCount: r.restartCount,
    };
    switch (r.kind) {
      case "running":
        return { ...base, state: { running: { startedAt: r.startedAt } } };
      case "waiting":
        return {
          ...base,
          state: { waiting: { reason: r.reason, message: r.message } },
          ...(r.withLast ? { lastState: { terminated } } : {}),
        };
      case "terminated":
        return { ...base, state: { terminated } };
      default:
        return base;
    }
  });

export type LogOutcome =
  | { kind: "non-empty"; body: string }
  | { kind: "empty"; body: "" }
  | { kind: "error"; reason: string };

/** Log fetch outcomes: a non-empty body, an empty body, or an API error carrying a reason. */
export const logOutcomeArb: fc.Arbitrary<LogOutcome> = fc.oneof(
  fc
    .string({ unit: "grapheme", minLength: 1, maxLength: 60 })
    .filter((s) => s.trim() !== "")
    .map((body): LogOutcome => ({ kind: "non-empty", body })),
  fc.constant<LogOutcome>({ kind: "empty", body: "" }),
  fc
    .stringMatching(/^[a-z][a-z ]{4,30}[a-z]$/)
    .map((reason): LogOutcome => ({ kind: "error", reason })),
);

/** Event records with any mix of null timestamps. Names are unique per generated value. */
export const eventRecordArb: fc.Arbitrary<CoreV1Event> = fc
  .record({
    name: fc.stringMatching(/^[a-z][a-z0-9]{3,10}$/),
    podName: label,
    type: fc.constantFrom("Normal" as const, "Warning" as const),
    reason: fc.constantFrom("Started", "BackOff", "Failed", "Pulling", "Killing"),
    message: fc.string({ unit: "grapheme", maxLength: 40 }),
    firstTimestamp: fc.option(date, { nil: null }),
    lastTimestamp: fc.option(date, { nil: null }),
    eventTime: fc.option(date, { nil: null }),
    creationTimestamp: date,
  })
  .map((r) => buildEvent(r));

export interface RsAnnotations {
  revision: number | null;
  changeCause: string | null;
}

/** ReplicaSet annotations: revision (may be absent) and change-cause (may be absent). */
export const replicaSetAnnotationsArb: fc.Arbitrary<RsAnnotations> = fc.record({
  revision: fc.option(fc.integer({ min: 1, max: 1000 }), { nil: null }),
  changeCause: fc.option(
    fc.string({ unit: "grapheme", minLength: 1, maxLength: 30 }),
    { nil: null },
  ),
});

export type SecretType = "aws_access_key" | "bearer_token" | "jwt" | "credential_assignment" | "pem_private_key";

export interface SeededSecret {
  type: SecretType;
  /** The sensitive value that must not survive redaction. */
  secret: string;
  /** The text containing the secret, as it appears in the input. */
  snippet: string;
}

const alnum = (min: number, max: number) => fc.stringMatching(new RegExp(`^[A-Za-z0-9]{${min},${max}}$`));
const upperAlnum = (n: number) => fc.stringMatching(new RegExp(`^[A-Z0-9]{${n}}$`));
const b64url = (min: number, max: number) => fc.stringMatching(new RegExp(`^[A-Za-z0-9_-]{${min},${max}}$`));

const awsKey: fc.Arbitrary<SeededSecret> = fc
  .tuple(fc.constantFrom("AKIA", "ASIA"), upperAlnum(16))
  .map(([p, rest]) => ({ type: "aws_access_key", secret: p + rest, snippet: p + rest }));

const bearer: fc.Arbitrary<SeededSecret> = alnum(12, 30).map((t) => ({
  type: "bearer_token",
  secret: t,
  snippet: `Bearer ${t}`,
}));

const jwt: fc.Arbitrary<SeededSecret> = fc.tuple(b64url(4, 20), b64url(4, 20), b64url(4, 20)).map(([a, b, c]) => {
  const t = `eyJ${a}.${b}.${c}`;
  return { type: "jwt", secret: t, snippet: t };
});

const assignment: fc.Arbitrary<SeededSecret> = fc
  .tuple(fc.constantFrom("password", "token", "secret", "api_key"), alnum(8, 24))
  .map(([k, v]) => ({ type: "credential_assignment", secret: v, snippet: `${k}=${v}` }));

const pem: fc.Arbitrary<SeededSecret> = fc
  .tuple(fc.constantFrom("RSA ", "EC ", ""), fc.array(fc.stringMatching(/^[A-Za-z0-9+/]{16,40}$/), { minLength: 1, maxLength: 4 }))
  .map(([kind, lines]) => {
    const body = lines.join("\n");
    return {
      type: "pem_private_key",
      secret: body,
      snippet: `-----BEGIN ${kind}PRIVATE KEY-----\n${body}\n-----END ${kind}PRIVATE KEY-----`,
    };
  });

/** One arbitrary per secret type, with its seed. */
export const seededSecretArb: fc.Arbitrary<SeededSecret> = fc.oneof(awsKey, bearer, jwt, assignment, pem);

/** Plain filler that cannot form a secret on its own. */
const filler = fc.stringMatching(/^[a-z ]{0,30}$/);

export interface SecretSeededText {
  text: string;
  seeds: SeededSecret[];
}

/** Text with one or more known secrets embedded at random offsets, separated by whitespace. */
export const secretSeededTextArb: fc.Arbitrary<SecretSeededText> = fc
  .array(fc.tuple(filler, seededSecretArb), { minLength: 1, maxLength: 3 })
  .chain((parts) => filler.map((tail) => ({ parts, tail })))
  .map(({ parts, tail }) => ({
    text: parts.map(([pre, s]) => `${pre}\n${s.snippet}\n`).join("") + tail,
    seeds: parts.map(([, s]) => s),
  }));
