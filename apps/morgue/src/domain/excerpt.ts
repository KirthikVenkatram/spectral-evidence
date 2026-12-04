export interface Excerpt {
  /** Whole lines of the content, joined with "\n". Omitted stretches appear as a "…" line. */
  text: string;
  /** True when the excerpt leaves out part of the content. */
  trimmed: boolean;
}

/**
 * The lines that contain each quote (a quote that spans lines keeps all its lines) plus `context`
 * lines on each side. Returns null when no quote occurs in the content.
 */
export function excerptFor(content: string, quotes: readonly string[], context = 1): Excerpt | null {
  const lines = content.split("\n");
  const starts: number[] = [];
  let pos = 0;
  for (const line of lines) {
    starts.push(pos);
    pos += line.length + 1;
  }
  const lineAt = (offset: number): number => {
    let at = 0;
    for (let i = 0; i < starts.length; i++) if ((starts[i] ?? 0) <= offset) at = i;
    return at;
  };
  const keep = new Set<number>();
  let found = false;
  for (const quote of quotes) {
    if (quote === "") continue;
    const i = content.indexOf(quote);
    if (i < 0) continue;
    found = true;
    const first = lineAt(i);
    const last = lineAt(i + quote.length - 1);
    for (let n = Math.max(0, first - context); n <= Math.min(lines.length - 1, last + context); n++) keep.add(n);
  }
  if (!found) return null;
  const out: string[] = [];
  let prev = -1;
  for (const n of [...keep].sort((a, b) => a - b)) {
    if (n > prev + 1) out.push("…");
    out.push(lines[n] ?? "");
    prev = n;
  }
  if (prev < lines.length - 1) out.push("…");
  return { text: out.join("\n"), trimmed: keep.size < lines.length };
}
