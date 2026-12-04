import { useEffect, useMemo, useRef, useState } from "react";
import { animate, motion, useMotionValue, type AnimationPlaybackControls } from "motion/react";
import { useReducedMotion } from "../hooks/useReducedMotion.js";
import { dialFontSize } from "../domain/dialFont.js";
import { spellPath } from "../domain/spelling.js";
import "./OuijaBoard.css";

export const SILENT_TEXT = "THE SPIRITS ARE SILENT";
export const INSTRUCTION_TEXT = "Pick a question, then press Summon the answer";
const SILENT_HINT = "Nothing left to quote. Restore evidence to ask again.";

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
  /** When true the planchette rests on GOOD BYE and the board shows "THE SPIRITS ARE SILENT" and no word. */
  silent?: boolean;
  /** One line shown under the verdict once it is spelled, such as "probable, by E009" (Req 9.5). Not read by the live region. */
  summary?: string | undefined;
  /** Called with true while the board is spelling and false otherwise. Lets the page disable "Summon the answer". */
  onSpellingChange?: ((spelling: boolean) => void) | undefined;
}

export interface Point {
  x: number;
  y: number;
}

/** Ring geometry of the previous dial. `buildLayout` keeps its contract and its property tests. */
export const DIAL_SIZE = 340;
export const DIAL_CENTER: Point = { x: DIAL_SIZE / 2, y: DIAL_SIZE / 2 };
export const DIAL_RADIUS = 140;
export const LENS_RADIUS = 23;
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

/** Wood board geometry from docs/mockup-v2/Board.dc.html, in viewBox units (520 x 380). */
export const BOARD_WIDTH = 520;
export const BOARD_HEIGHT = 380;
const ARC_RADIUS = 620;

export interface BoardPoint extends Point {
  /** Rotation in degrees, so each letter stands upright on its arc. */
  rot: number;
}

function arc(out: Map<string, BoardPoint>, letters: string, cx: number, cy: number, half: number): void {
  const chars = letters.split("");
  chars.forEach((ch, i) => {
    const angle = -90 - half + (i * 2 * half) / (chars.length - 1);
    const rad = (angle * Math.PI) / 180;
    out.set(ch, { x: cx + ARC_RADIUS * Math.cos(rad), y: cy + ARC_RADIUS * Math.sin(rad), rot: angle + 90 });
  });
}

/** Two arched rows: A to M above, N to Z below. */
export function buildBoardLayout(): Map<string, BoardPoint> {
  const map = new Map<string, BoardPoint>();
  arc(map, "ABCDEFGHIJKLM", 260, 700, 19.8);
  arc(map, "NOPQRSTUVWXYZ", 260, 760, 17.8);
  return map;
}

const BOARD_LAYOUT = buildBoardLayout();
const DIGITS = "1234567890".split("").map((ch, i) => ({ ch, x: 110 + i * 33.3, y: 292 }));
/** Where the planchette waits before the first ask, and where it rests when the spirits are silent. */
export const PLANCHETTE_REST: Point = { x: 470, y: 300 };
export const GOOD_BYE_POINT: Point = { x: 260, y: 348 };
const SILENT_MOVE_MS = 400;
/** Time the planchette takes to hop to each letter (Req 16.4). Independent of the domain spelling budget. */
export const LETTER_MS = 720;
/** Pause after the last letter lights before the word and "<level>, by <id>" fade in (Req 16.5). */
export const REVEAL_DELAY_MS = 650;

/** Motion options for one lens move (Req 7.4). A duration-based spring settles within `delayMs`. */
export function lensMove(delayMs: number) {
  return { type: "spring", duration: delayMs / 1000, bounce: 0.25 } as const;
}

interface PlannedStep {
  letter: string;
  at: Point | undefined;
  delayMs: number;
}

/** One step per letter of `word`. A character that is not on the board has no point and does not move the planchette. */
function stepsFor(word: string): PlannedStep[] {
  return spellPath(word).map((step) => ({ letter: step.letter, at: BOARD_LAYOUT.get(step.letter), delayMs: LETTER_MS }));
}

/** Verdict font size in `cqi` units: 8.2 for short words, shrinking with `dialFontSize` for long ones. */
export function wordSizeCqi(word: string): number {
  const t = (dialFontSize(word) - 10) / (28 - 10);
  return Math.round((5.2 + t * 3) * 100) / 100;
}

type BoardState = "idle" | "spelling" | "done";

/**
 * The Board (Req 9). An SVG wood board holds the glyphs, letters, digits, GOOD BYE and the brass
 * planchette. The verdict is real text over the board. One `aria-live` announcement is made per
 * ask, never per letter. Plays no sound.
 */
export function OuijaBoard({ verdictWord, askCount, silent = false, summary, onSpellingChange }: OuijaBoardProps) {
  const word = silent ? "SILENT" : verdictWord;
  const text = silent ? SILENT_TEXT : word;
  const reduced = useReducedMotion();

  const x = useMotionValue(PLANCHETTE_REST.x);
  const y = useMotionValue(PLANCHETTE_REST.y);
  const [shownText, setShownText] = useState<string | null>(null);
  const [spelling, setSpelling] = useState(false);
  const [spelled, setSpelled] = useState(0);
  const [announcement, setAnnouncement] = useState<{ id: number; text: string } | null>(null);
  const [at, setAt] = useState<string | null>(null);
  const announceId = useRef(0);

  const textRef = useRef(text);
  textRef.current = text;

  useEffect(() => {
    if (askCount <= 0 || word === null) return;
    // A silent answer does not spell: the planchette goes to GOOD BYE.
    const steps: PlannedStep[] = silent
      ? [{ letter: "GOODBYE", at: GOOD_BYE_POINT, delayMs: SILENT_MOVE_MS }]
      : stepsFor(word);
    const last = [...steps].reverse().find((s) => s.at !== undefined);
    const finalText = textRef.current ?? word;

    announceId.current += 1;
    setAnnouncement({ id: announceId.current, text: finalText });

    const finish = () => {
      if (last?.at) {
        x.set(last.at.x);
        y.set(last.at.y);
        setAt(last.letter);
      }
      setSpelled(steps.length);
      setSpelling(false);
      setShownText(finalText);
    };

    if (reduced) {
      finish();
      return;
    }

    let cancelled = false;
    let revealTimer: ReturnType<typeof setTimeout> | undefined;
    let running: AnimationPlaybackControls[] = [];
    setSpelling(true);
    setSpelled(0);
    setShownText(null);

    void (async () => {
      for (const [i, step] of steps.entries()) {
        if (cancelled) return;
        if (step.at) {
          setAt(step.letter);
          const options = lensMove(step.delayMs);
          running = [animate(x, step.at.x, options), animate(y, step.at.y, options)];
          await Promise.all(running.map((c) => c.finished ?? c));
        }
        if (!cancelled) setSpelled(i + 1);
      }
      if (cancelled) return;
      // A silent answer has no word to fade in, so only a spelled word waits.
      if (silent) {
        finish();
        return;
      }
      revealTimer = setTimeout(finish, REVEAL_DELAY_MS);
    })();

    return () => {
      // A new ask (or unmount) completes the running spelling at once.
      cancelled = true;
      if (revealTimer !== undefined) clearTimeout(revealTimer);
      for (const c of running) c.stop();
      if (last?.at) {
        x.set(last.at.x);
        y.set(last.at.y);
      }
    };
  }, [askCount, word, silent, x, y, reduced]);

  const asked = askCount > 0 && word !== null;
  const state: BoardState = !asked ? "idle" : spelling || shownText === null ? "spelling" : "done";
  const isSilent = silent && state === "done";

  const onSpellingChangeRef = useRef(onSpellingChange);
  onSpellingChangeRef.current = onSpellingChange;
  const isSpelling = state === "spelling";
  useEffect(() => {
    onSpellingChangeRef.current?.(isSpelling);
  }, [isSpelling]);

  const letters = useMemo(() => Array.from(word ?? ""), [word]);
  const lit = useMemo(() => {
    if (silent) return new Set<string>();
    if (state === "done") return new Set(letters);
    if (state === "spelling") return new Set(letters.slice(0, spelled));
    return new Set<string>();
  }, [silent, state, letters, spelled]);
  const current = state === "spelling" && !silent && spelled > 0 ? (letters[spelled - 1] ?? null) : null;
  const trail = useMemo(() => {
    if (state !== "spelling" || silent || spelled < 2) return "";
    return letters
      .slice(0, spelled)
      .map((c) => BOARD_LAYOUT.get(c))
      .filter((p): p is BoardPoint => p !== undefined)
      .map((p) => `${p.x.toFixed(2)},${p.y.toFixed(2)}`)
      .join(" ");
  }, [state, silent, spelled, letters]);

  const glowing = state === "spelling" || (state === "done" && !silent);
  const progress = letters.map((c, i) => (i < spelled ? c : "·"));

  return (
    <section className="ouija" aria-labelledby="ouija-heading" data-motion={reduced ? "off" : "on"}>
      <h2 id="ouija-heading" className="visually-hidden">
        The spirit board
      </h2>
      <div className="board" data-state={isSilent ? "silent" : state} data-testid="ouija-board">
        <svg
          className="board__svg"
          viewBox={`0 0 ${BOARD_WIDTH} ${BOARD_HEIGHT}`}
          role="img"
          aria-label="Spirit board with the letters A to Z, the digits 1 to 0, YES, NO and GOOD BYE"
          data-testid="ouija-svg"
        >
          <defs>
            <pattern id="ouija-grain-fine" width="7" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(2)">
              <rect className="board__grain-light" width="1" height="8" />
            </pattern>
            <pattern id="ouija-grain-coarse" width="19" height="8" patternUnits="userSpaceOnUse" patternTransform="rotate(-2)">
              <rect className="board__grain-dark" width="2" height="8" />
            </pattern>
            <radialGradient id="ouija-wood" cx="50%" cy="40%" r="70%">
              <stop className="board__wood-hi" offset="0" />
              <stop className="board__wood-lo" offset="0.85" />
            </radialGradient>
            <radialGradient id="ouija-shade" cx="50%" cy="50%" r="70%">
              <stop offset="0.6" stopColor="#000" stopOpacity="0" />
              <stop offset="1" stopColor="#000" stopOpacity="0.6" />
            </radialGradient>
            <radialGradient id="ouija-candle" cx="50%" cy="50%" r="50%">
              <stop className="board__stop-amber" offset="0" stopOpacity="0.2" />
              <stop className="board__stop-amber" offset="1" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="ouija-glow-mint" cx="50%" cy="50%" r="50%">
              <stop className="board__stop-mint" offset="0" stopOpacity="0.22" />
              <stop className="board__stop-mint" offset="0.65" stopOpacity="0" />
            </radialGradient>
            <radialGradient id="ouija-glow-amber" cx="50%" cy="50%" r="50%">
              <stop className="board__stop-amber" offset="0" stopOpacity="0.12" />
              <stop className="board__stop-amber" offset="0.65" stopOpacity="0" />
            </radialGradient>
            <clipPath id="ouija-clip">
              <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} rx="18" />
            </clipPath>
          </defs>

          <g clipPath="url(#ouija-clip)">
            <g aria-hidden="true" data-testid="board-wood">
              <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="url(#ouija-wood)" />
              <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="url(#ouija-grain-fine)" />
              <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="url(#ouija-grain-coarse)" />
              <rect width={BOARD_WIDTH} height={BOARD_HEIGHT} fill="url(#ouija-shade)" />
              <rect className="board__frame" x="4" y="4" width={BOARD_WIDTH - 8} height={BOARD_HEIGHT - 8} rx="14" />
              <rect className="board__frame-line" x="8.5" y="8.5" width={BOARD_WIDTH - 17} height={BOARD_HEIGHT - 17} rx="10" />
              <ellipse className="board__candle" cx="260" cy="40" rx="312" ry="171" fill="url(#ouija-candle)" />
            </g>

            <g aria-hidden="true" className="board__glyphs">
              <g transform="translate(52.2 14) scale(0.9)" className="board__glyph">
                <circle cx="20" cy="20" r="7" />
                <path d="M20 4v5M20 31v5M4 20h5M31 20h5M8.7 8.7l3.5 3.5M27.8 27.8l3.5 3.5M8.7 31.3l3.5-3.5M27.8 12.2l3.5-3.5" />
              </g>
              <g transform="translate(431.8 14) scale(0.9)" className="board__glyph">
                <path d="M26 6a14 14 0 1 0 8 22A12 12 0 0 1 26 6z" />
              </g>
            </g>
            <g aria-hidden="true" className="board__words">
              <text className="board__corner" x="70.2" y="72" data-word="YES" textAnchor="middle">
                YES
              </text>
              <text className="board__corner" x="449.8" y="72" data-word="NO" textAnchor="middle">
                NO
              </text>
            </g>

            <g aria-hidden="true" className="board__letters">
              {[...BOARD_LAYOUT.entries()].map(([ch, p]) => (
                <text
                  key={ch}
                  className={`dial__char${lit.has(ch) ? " dial__char--lit" : ""}${current === ch ? " dial__char--current" : ""}`}
                  x={p.x}
                  y={p.y}
                  transform={`rotate(${p.rot.toFixed(1)} ${p.x} ${p.y})`}
                  data-letter={ch}
                >
                  {ch}
                </text>
              ))}
              {DIGITS.map((d) => (
                <text key={d.ch} className="board__digit" x={d.x} y={d.y} data-digit={d.ch}>
                  {d.ch}
                </text>
              ))}
              <text
                className={`board__goodbye${isSilent ? " board__goodbye--lit" : ""}`}
                x={GOOD_BYE_POINT.x}
                y={GOOD_BYE_POINT.y}
                data-word="GOOD BYE"
              >
                GOOD BYE
              </text>
            </g>

            {trail ? (
              <g aria-hidden="true">
                <polyline className="board__trail" points={trail} data-testid="board-trail" />
              </g>
            ) : null}

            <motion.g
              className={`ouija__planchette board__planchette${isSilent ? " board__planchette--silent" : ""}`}
              style={{ x, y }}
              data-testid="planchette"
              data-at={at ?? ""}
              aria-hidden="true"
            >
              <circle className="board__glow" r="120" fill={glowing ? "url(#ouija-glow-mint)" : "url(#ouija-glow-amber)"} />
              <g className="board__planchette-sway">
              <g className="board__planchette-art" transform="translate(-32.5 -34.8) scale(1.1607)">
                <path
                  className="planchette__body"
                  d="M28 3 C45 14 54 30 52 44 C50 56 40 61 28 61 C16 61 6 56 4 44 C2 30 11 14 28 3 Z"
                />
                <path
                  className="planchette__inlay"
                  d="M28 7 C42 17 50 31 48.5 43 C47 53 39 57.5 28 57.5 C17 57.5 9 53 7.5 43 C6 31 14 17 28 7 Z"
                />
                <circle className="planchette__lens" cx="28" cy="30" r="11" />
                <circle className="planchette__shine" cx="24.5" cy="26.5" r="3" />
                <circle className="planchette__stud" cx="16" cy="52" r="2" />
                <circle className="planchette__stud" cx="40" cy="52" r="2" />
                <circle className="planchette__stud" cx="28" cy="10" r="2" />
              </g>
              </g>
            </motion.g>
          </g>
        </svg>

        <div className="board__centre">
          {state === "idle" ? (
            <p className="board__text board__text--idle" data-state="idle" data-testid="ouija-text">
              Pick a question, then press <span className="board__accent">Summon the answer</span>
            </p>
          ) : null}
          {state === "spelling" ? (
            <>
              <p
                className="board__text board__text--spelling"
                data-state="spelling"
                data-testid="ouija-text"
                style={{ "--word-size": wordSizeCqi(word ?? "") } as React.CSSProperties}
              >
                {silent ? "The spirits are listening…" : progress.join("")}
              </p>
              <span className="board__hint">the planchette is moving…</span>
            </>
          ) : null}
          {state === "done" && !silent ? (
            <>
              <p
                className="board__text board__text--word"
                data-state="done"
                data-testid="ouija-text"
                style={{ "--word-size": wordSizeCqi(word ?? "") } as React.CSSProperties}
              >
                {shownText}
              </p>
              {summary ? (
                <p className="board__summary" data-testid="ouija-summary">
                  {summary}
                </p>
              ) : null}
            </>
          ) : null}
          {isSilent ? (
            <>
              <p className="board__text board__text--silent" data-state="done" data-silent="true" data-testid="ouija-text">
                {SILENT_TEXT}
              </p>
              <span className="board__hint">{SILENT_HINT}</span>
            </>
          ) : null}
        </div>
      </div>
      <div className="ouija__live" role="status" aria-live="polite" aria-atomic="true" data-testid="ouija-live">
        {announcement ? <span key={announcement.id}>{announcement.text}</span> : null}
      </div>
    </section>
  );
}
