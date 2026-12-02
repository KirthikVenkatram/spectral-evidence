/** Human-readable names for evidence kinds. */
const KIND_LABELS: Readonly<Record<string, string>> = {
  container_status: "container status",
  event: "cluster events",
  previous_logs: "previous container logs",
  current_logs: "current container logs",
  rollout: "rollout history",
  node_condition: "node conditions",
  pod_spec: "pod spec",
  neighbor_pod: "neighbor pod state",
};

const KIND_PREFIX = /^([a-z_]+):\s*(.*)$/s;

function sentence(text: string): string {
  const t = text.trim().replace(/[.\s]+$/, "");
  return t === "" ? "" : `${t[0]!.toUpperCase()}${t.slice(1)}.`;
}

function kindSentence(kind: string, reason: string): string {
  const label = KIND_LABELS[kind]!;
  const head = `${label[0]!.toUpperCase()}${label.slice(1)} could not be established`;
  const r = reason.trim().replace(/[.\s]+$/, "");
  return r === "" ? `${head}.` : `${head}: ${r}.`;
}

/** Recognises a sentence produced by `kindSentence`, so normalisation is idempotent. */
function parseOwnSentence(entry: string): { kind: string; reason: string } | undefined {
  for (const kind of Object.keys(KIND_LABELS)) {
    const head = kindSentence(kind, "").slice(0, -1);
    if (entry === `${head}.`) return { kind, reason: "" };
    if (entry.startsWith(`${head}: `)) return { kind, reason: entry.slice(head.length + 2).replace(/\.$/, "") };
  }
  return undefined;
}

/** Unambiguous phrases that name a kind in free text. `event` and `rollout` are left out on purpose. */
const KIND_MENTIONS: ReadonlyArray<readonly [string, RegExp]> = [
  ["previous_logs", /previous[ _](container[ _])?logs/i],
  ["current_logs", /current[ _](container[ _])?logs/i],
  ["container_status", /container[ _]status/i],
  ["node_condition", /node[ _]conditions?/i],
  ["pod_spec", /pod[ _]spec/i],
];

function mentionedKind(text: string): string | undefined {
  const hits = KIND_MENTIONS.filter(([, re]) => re.test(text));
  return hits.length === 1 ? hits[0]![0] : undefined;
}

/**
 * Turns raw cannotEstablish entries into plain sentences.
 * - `<kind>: <reason>` entries are grouped by kind and reduced to one sentence per kind,
 *   keeping the most specific reason (the longest; ties go to the lower code-unit order).
 * - A bare kind name becomes a sentence for that kind.
 * - Other entries become sentences as they are.
 * - Duplicates are removed (case-insensitive). Kind sentences come first in first-seen order.
 */
export function normalizeCannotEstablish(entries: readonly string[]): string[] {
  const reasons = new Map<string, string>();
  const others: string[] = [];

  const offer = (kind: string, reason: string): void => {
    const prev = reasons.get(kind);
    if (
      prev === undefined ||
      reason.length > prev.length ||
      (reason.length === prev.length && reason < prev)
    ) {
      reasons.set(kind, reason);
    }
  };

  for (const raw of entries) {
    const entry = raw.trim();
    if (entry === "") continue;
    const m = KIND_PREFIX.exec(entry);
    const own = parseOwnSentence(entry);
    if (own) offer(own.kind, own.reason);
    else if (m && Object.hasOwn(KIND_LABELS, m[1]!)) offer(m[1]!, m[2]!.trim());
    else if (Object.hasOwn(KIND_LABELS, entry)) offer(entry, "");
    else others.push(entry);
  }

  // A free-form sentence about a kind that already has a sentence is a duplicate of it.
  for (let i = others.length - 1; i >= 0; i--) {
    const kind = mentionedKind(others[i]!);
    if (kind !== undefined && reasons.has(kind)) others.splice(i, 1);
  }

  const out: string[] = [];
  const seen = new Set<string>();
  const add = (s: string): void => {
    const key = s.toLowerCase();
    if (s !== "" && !seen.has(key)) {
      seen.add(key);
      out.push(s);
    }
  };
  for (const [kind, reason] of reasons) add(kindSentence(kind, reason));
  for (const o of others) add(sentence(o));
  return out;
}
