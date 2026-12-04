import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, type AnimationPlaybackControls } from "motion/react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { spellPath } from "../domain/spelling.js";
import "./OuijaBoard.css";

export const SILENT_TEXT = "THE SPIRITS ARE SILENT";
export const INSTRUCTION_TEXT = "Pick a question, then press Summon the answer";

export interface OuijaBoardProps {
  /**
   * The word to spell (a Verdict_Word, e.g. "OOM" or "SILENT"), or null when
   * there is nothing to spell yet.
   */
  verdictWord: string | null;
  /**
   * Number of times the user has pressed "Summon the answer". Each increment
   * respells the word, even when the word is unchanged. 0 means "not asked yet".
   * A change of `verdictWord` (for example after a Burn) also respells.
   */
  askCount: number;
  /** When true the board spells "SILENT" and shows "THE SPIRITS ARE SILENT". */
  silent?: boolean;
  /** One line shown under the verdict once it is spelled, such as "probable, by E009" (Req 7.6). Not read by the live region. */
  summary?: string | undefined;
}

export interface Point {
  x: number;
  y: number;
}

/** Dial geometry from docs/mockup/incident.dc.html: a 340px square, letters on a 140px radius. */
export const DIAL_SIZE = 340;
export const DIAL_CENTER: Point = { x: DIAL_SIZE / 2, y: DIAL_SIZE / 2 };
export const DIAL_RADIUS = 140;
export const LENS_RADIUS = 23;
/** The mockup's lens sits at (-11px, +159px) from the centre while idle. */
const REST: Point = { x: DIAL_CENTER.x - 11, y: DIAL_CENTER.y + 159 };
const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ".split("");

/** Letter `i` sits at angle `i * 360 / 26` clockwise from the top. */
export function buildLayout(): Map<string, Point> {
  const map = new Map<string, Point>();
  ALPHABET.forEach((ch, i) => {
    const angle = (i * 2 * Math.PI) / ALPHABET.length;
    map.set(ch, {
      x: DIAL_CENTER.x + DIAL_RADIUS * Math.sin(angle),
      y: DIAL_CENTER.y - DIAL_RADIUS * Math.cos(angle),
    });
  });
  return map;
}

const LAYOUT = buildLayout();
const WORDS: ReadonlyArray<{ label: string; at: Point }> = [
  { label: "YES", at: { x: 140, y: 88 } },
  { label: "NO", at: { x: 205, y: 88 } },
];

/** Motion options for one lens move (Req 7.4). A duration-based spring settles within `delayMs`. */
export function lensMove(delayMs: number) {
  return { type: "spring", duration: delayMs / 1000, bounce: 0.25 } as const;
}

/** Points for the letters of `word` that exist on the board, in order. */
function pointsFor(word: string): Array<{ letter: string; at: Point; delayMs: number }> {
  const out: Array<{ letter: string; at: Point; delayMs: number }> = [];
  for (const step of spellPath(word)) {
    const at = LAYOUT.get(step.letter);
    if (at) out.push({ letter: step.letter, at, delayMs: step.delayMs });
  }
  return out;
}

type DialState = "idle" | "spelling" | "done";

/**
 * The Dial (Req 7). A CSS conic ring and disc sit behind an SVG that holds the 26 letters,
 * YES, NO and the lens. The lens spells the word with Motion springs, a text rendering of the
 * word sits in the centre, and one `aria-live` announcement is made per ask. Plays no sound.
 */
export function OuijaBoard({ verdictWord, askCount, silent = false, summary }: OuijaBoardProps) {
  const word = silent ? "SILENT" : verdictWord;
  const text = silent ? SILENT_TEXT : word;
  const reduced = useReducedMotion();

  const x = useMotionValue(REST.x);
  const y = useMotionValue(REST.y);
  const [shownText, setShownText] = useState<string | null>(null);
  const [spelling, setSpelling] = useState(false);
  const [announcement, setAnnouncement] = useState<{ id: number; text: string } | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const announceId = useRef(0);

  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (askCount <= 0 || word === null) return;
    const steps = pointsFor(word);
    const last = steps[steps.length - 1];
    const finalText = textRef.current ?? word;

    announceId.current += 1;
    setAnnouncement({ id: announceId.current, text: finalText });

    const finish = () => {
      if (last) {
        x.set(last.at.x);
        y.set(last.at.y);
        setAt(last.letter);
      }
      setSpelling(false);
      setShownText(finalText);
    };

    if (reduced) {
      finish();
      return;
    }

    let cancelled = false;
    let running: AnimationPlaybackControls[] = [];
    setSpelling(true);
    setShownText(null);

    void (async () => {
      for (const step of steps) {
        if (cancelled) return;
        setAt(step.letter);
        const options = lensMove(step.delayMs);
        running = [animate(x, step.at.x, options), animate(y, step.at.y, options)];
        await Promise.all(running.map((c) => c.finished ?? c));
      }
      if (!cancelled) finish();
    })();

    return () => {
      // A new ask (or unmount) completes the running spelling at once.
      cancelled = true;
      for (const c of running) c.stop();
      if (last) {
        x.set(last.at.x);
        y.set(last.at.y);
      }
    };
  }, [askCount, word, x, y, reduced]);

  const asked = askCount > 0 && word !== null;
  const state: DialState = !asked ? "idle" : spelling || shownText === null ? "spelling" : "done";
  const status = useMemo(() => {
    if (state === "idle") return INSTRUCTION_TEXT;
    if (state === "spelling") return "The spirits are spelling…";
    return shownText ?? "";
  }, [state, shownText]);
  const caption = state === "done" ? "THE SPIRITS SAY" : state === "spelling" ? "THE SPIRITS SPELL" : "THE SPIRITS WAIT";
  const lit = useMemo(() => new Set(state === "done" && word ? Array.from(word) : []), [state, word]);

  return (
    <section className="ouija" aria-labelledby="ouija-heading" data-motion={reduced ? "off" : "on"}>
      <h2 id="ouija-heading" className="visually-hidden">
        The spirit board
      </h2>
      <div className="dial" style={{ width: DIAL_SIZE }}>
        <div className="dial__ring" aria-hidden="true" data-testid="dial-ring" />
        <div className="dial__disc" aria-hidden="true" />
        <div className="dial__inner" aria-hidden="true" />
        <svg
          className="dial__svg"
          viewBox={`0 0 ${DIAL_SIZE} ${DIAL_SIZE}`}
          role="img"
          aria-label="Spirit dial with the letters A to Z, YES and NO"
          data-testid="ouija-svg"
        >
          {WORDS.map((w) => (
            <text
              key={w.label}
              className={`dial__word dial__word--${w.label.toLowerCase()}`}
              x={w.at.x}
              y={w.at.y}
              data-word={w.label}
            >
              {w.label}
            </text>
          ))}
          {[...LAYOUT.entries()].map(([ch, p]) => (
            <text
              key={ch}
              className={`dial__char${lit.has(ch) ? " dial__char--lit" : ""}`}
              x={p.x}
              y={p.y}
              data-letter={ch}
            >
              {ch}
            </text>
          ))}
          <motion.g className="ouija__planchette dial__lens" style={{ x, y }} data-testid="planchette" data-at={at ?? ""}>
            <g className={`dial__lens-float${spelling ? " dial__lens-float--still" : ""}`}>
              <circle className="ouija__lens" r={LENS_RADIUS - 1} cx="0" cy="0" />
            </g>
          </motion.g>
        </svg>
        <div className="dial__centre">
          <div className="dial__caption">{caption}</div>
          <p
            className={`ouija__verdict dial__word-big${silent ? " ouija__verdict--silent" : ""}`}
            data-state={state}
            data-long={status.length > 8 ? "true" : undefined}
            data-testid="ouija-text"
          >
            {status}
          </p>
          {state === "done" && summary ? (
            <p className="dial__summary" data-testid="ouija-summary">
              {summary}
            </p>
          ) : null}
        </div>
      </div>
      <div className="ouija__live" role="status" aria-live="polite" aria-atomic="true" data-testid="ouija-live">
        {announcement ? <span key={announcement.id}>{announcement.text}</span> : null}
      </div>
    </section>
  );
}
