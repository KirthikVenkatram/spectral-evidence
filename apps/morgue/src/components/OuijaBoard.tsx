import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, type AnimationPlaybackControls } from "motion/react";
import { spellPath } from "../domain/spelling.js";
import "./OuijaBoard.css";

export const SILENT_TEXT = "THE SPIRITS ARE SILENT";
export const INSTRUCTION_TEXT = "Pick a question, then press Ask the spirits";

export interface OuijaBoardProps {
  /**
   * The word to spell (a Verdict_Word, e.g. "OOM" or "SILENT"), or null when
   * there is nothing to spell yet.
   */
  verdictWord: string | null;
  /**
   * Number of times the user has pressed "Ask the spirits". Each increment
   * respells the word, even when the word is unchanged. 0 means "not asked yet".
   * A change of `verdictWord` (for example after a Burn) also respells.
   */
  askCount: number;
  /** When true the board spells "SILENT" and shows "THE SPIRITS ARE SILENT". */
  silent?: boolean;
}

interface Point {
  x: number;
  y: number;
}

const VIEW_W = 640;
const VIEW_H = 340;
const REST: Point = { x: VIEW_W / 2, y: 112 };

const ROW_ONE = "ABCDEFGHIJKLM".split("");
const ROW_TWO = "NOPQRSTUVWXYZ".split("");
const DIGITS = "0123456789".split("");

function buildLayout(): Map<string, Point> {
  const map = new Map<string, Point>();
  const rowStep = (VIEW_W - 104) / 12;
  ROW_ONE.forEach((c, i) => map.set(c, { x: 52 + i * rowStep, y: 160 }));
  ROW_TWO.forEach((c, i) => map.set(c, { x: 52 + i * rowStep, y: 215 }));
  const digitStep = 48;
  const digitStart = VIEW_W / 2 - (digitStep * (DIGITS.length - 1)) / 2;
  DIGITS.forEach((c, i) => map.set(c, { x: digitStart + i * digitStep, y: 270 }));
  return map;
}

const LAYOUT = buildLayout();
const WORDS: ReadonlyArray<{ label: string; at: Point }> = [
  { label: "YES", at: { x: 110, y: 64 } },
  { label: "NO", at: { x: 530, y: 64 } },
  { label: "GOODBYE", at: { x: VIEW_W / 2, y: 318 } },
];

function prefersReducedMotion(): boolean {
  return (
    typeof window !== "undefined" &&
    typeof window.matchMedia === "function" &&
    window.matchMedia("(prefers-reduced-motion: reduce)").matches
  );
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

/**
 * Ouija_Board (Req 8). SVG board with a Planchette that spells the word with
 * Motion, a text rendering of the word beside it, and one aria-live
 * announcement per ask. Plays no sound.
 */
export function OuijaBoard({ verdictWord, askCount, silent = false }: OuijaBoardProps) {
  const word = silent ? "SILENT" : verdictWord;
  const text = silent ? SILENT_TEXT : word;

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

    if (prefersReducedMotion()) {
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
        const options = { duration: step.delayMs / 1000, ease: "easeInOut" } as const;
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
  }, [askCount, word, x, y]);

  const asked = askCount > 0 && word !== null;
  const status = useMemo(() => {
    if (!asked) return INSTRUCTION_TEXT;
    if (spelling || shownText === null) return "The spirits are spelling…";
    return shownText;
  }, [asked, spelling, shownText]);

  return (
    <section className="ouija" aria-labelledby="ouija-heading">
      <h2 id="ouija-heading" className="ouija__heading">
        The spirit board
      </h2>
      <div className="ouija__layout">
        <svg
          className="ouija__svg"
          viewBox={`0 0 ${VIEW_W} ${VIEW_H}`}
          role="img"
          aria-label="Ouija board with the alphabet, digits, YES, NO and GOODBYE"
          data-testid="ouija-svg"
        >
          <rect className="ouija__plate" x="4" y="4" width={VIEW_W - 8} height={VIEW_H - 8} rx="24" />
          {WORDS.map((w) => (
            <text key={w.label} className="ouija__word" x={w.at.x} y={w.at.y} data-word={w.label}>
              {w.label}
            </text>
          ))}
          {[...LAYOUT.entries()].map(([ch, p]) => (
            <text key={ch} className="ouija__char" x={p.x} y={p.y} data-letter={ch}>
              {ch}
            </text>
          ))}
          <motion.g className="ouija__planchette" style={{ x, y }} data-testid="planchette" data-at={at ?? ""}>
            <circle className="ouija__lens" r="20" cx="0" cy="0" />
            <circle className="ouija__lens-core" r="3" cx="0" cy="0" />
          </motion.g>
        </svg>
        <div className="ouija__result">
          <p
            className={`ouija__verdict${silent ? " ouija__verdict--silent" : ""}`}
            data-testid="ouija-text"
          >
            {status}
          </p>
        </div>
      </div>
      <div className="ouija__live" role="status" aria-live="polite" aria-atomic="true" data-testid="ouija-live">
        {announcement ? <span key={announcement.id}>{announcement.text}</span> : null}
      </div>
    </section>
  );
}
