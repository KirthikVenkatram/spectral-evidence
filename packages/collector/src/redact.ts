// Secret redaction. Pure, synchronous and dependency-free.
// Five ordered rules run in sequence, each over the output of the previous one.
// No rule can match an already-inserted `[REDACTED:<type>]` placeholder, which
// makes redact() idempotent.

export const REDACTION_RULES_VERSION = "1";

export interface RedactResult {
  text: string;
  count: number;
}

type SecretType =
  | "aws_access_key"
  | "bearer_token"
  | "jwt"
  | "credential_assignment"
  | "pem_private_key";

interface Rule {
  type: SecretType;
  pattern: RegExp;
  // Receives the match groups and returns the replacement.
  replace: (match: string, ...groups: string[]) => string;
}

const placeholder = (type: SecretType): string => `[REDACTED:${type}]`;

const RULES: readonly Rule[] = [
  {
    type: "aws_access_key",
    pattern: /\b(?:AKIA|ASIA)[0-9A-Z]{16}\b/g,
    replace: () => placeholder("aws_access_key"),
  },
  {
    // Keep the "Bearer " prefix, replace the token. `[` is not in the token
    // class, so a placeholder is never re-matched.
    type: "bearer_token",
    pattern: /\b(Bearer\s+)[A-Za-z0-9\-._~+/]+=*/gi,
    replace: (_m, prefix) => `${prefix}${placeholder("bearer_token")}`,
  },
  {
    type: "jwt",
    pattern: /\beyJ[A-Za-z0-9_-]+\.[A-Za-z0-9_-]+\.[A-Za-z0-9_-]*/g,
    replace: () => placeholder("jwt"),
  },
  {
    // Keep the key and "=", replace the value. The lookahead skips placeholders.
    type: "credential_assignment",
    pattern: /((?:password|token|secret|api_key)\s*=\s*["']?)(?!\[REDACTED:)[^\s"'&,;]+/gi,
    replace: (_m, prefix) => `${prefix}${placeholder("credential_assignment")}`,
  },
  {
    type: "pem_private_key",
    pattern: /-----BEGIN [A-Z ]*PRIVATE KEY-----[\s\S]*?-----END [A-Z ]*PRIVATE KEY-----/g,
    replace: () => placeholder("pem_private_key"),
  },
];

export function redact(text: string): RedactResult {
  let current = text;
  let count = 0;
  for (const rule of RULES) {
    current = current.replace(rule.pattern, (...args: unknown[]) => {
      count += 1;
      const groups = args.slice(0, -2) as string[];
      // args: match, ...captures, offset, string
      const [match, ...captures] = groups;
      return rule.replace(match as string, ...captures);
    });
  }
  return { text: current, count };
}

// Redact every string value in a parsed JSON structure. Object keys are never
// touched. Redacting values (not serialized text) keeps the JSON valid: a
// secret next to a quote or backslash cannot swallow escape characters.
export function redactJsonStrings(value: unknown): { value: unknown; count: number } {
  if (typeof value === "string") {
    const r = redact(value);
    return { value: r.text, count: r.count };
  }
  if (Array.isArray(value)) {
    let count = 0;
    const out = value.map((item: unknown) => {
      const r = redactJsonStrings(item);
      count += r.count;
      return r.value;
    });
    return { value: out, count };
  }
  if (value !== null && typeof value === "object") {
    let count = 0;
    const out: Record<string, unknown> = {};
    for (const [k, v] of Object.entries(value)) {
      const r = redactJsonStrings(v);
      count += r.count;
      Object.defineProperty(out, k, { value: r.value, enumerable: true, writable: true, configurable: true });
    }
    return { value: out, count };
  }
  return { value, count: 0 };
}
