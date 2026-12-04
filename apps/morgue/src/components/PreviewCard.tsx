import { useEffect, useMemo, useState, type CSSProperties } from "react";
import type { EvidenceBundle, PrecomputedAnswer } from "@spectral/schema";
import { useMorgueData } from "../data/DataContext.js";
import { headlineClaim } from "../domain/headlineClaim.js";
import { burnedVerdictLevel, formatTeaserLine, teaserLines } from "../domain/teaserLines.js";
import { buildTeaser } from "./previewTeaser.js";

/** The one evidence id that is always shown as a teaser line, even when burning it changes nothing. */
export const TEASER_EXTRA_EVIDENCE_ID = "E007";

export interface PreviewCardProps {
  /** The Featured_Case (the Grimstone pick). Null when there is no case. */
  bundle: EvidenceBundle | null;
  /** Zero-based position of the Featured_Case in the home sort order. Shown as "DRAWER 00n". */
  index?: number | undefined;
}

/** Usable width for the verdict word under the mini board, and its size bounds in px. */
export const PREVIEW_WORD_USABLE_PX = 260;
const PREVIEW_WORD_MAX_PX = 34;
const PREVIEW_WORD_MIN_PX = 14;
/** Average bold Cinzel glyph width in em, letter spacing included. */
export const PREVIEW_GLYPH_EM = 0.9;

/** Font size in px so any verdict word, even a seven-letter one, fits under the mini board on one line. */
export function previewWordSize(word: string): number {
  const len = Math.max(word.length, 1);
  const px = Math.floor(PREVIEW_WORD_USABLE_PX / (len * PREVIEW_GLYPH_EM));
  return Math.max(PREVIEW_WORD_MIN_PX, Math.min(PREVIEW_WORD_MAX_PX, px));
}

const ALPHABET = "ABCDEFGHIJKLMNOPQRSTUVWXYZ";
const ROW_SIZE = 13;
const BOARD_W = 300;
const BOARD_H = 64;

/** Position of one letter on two shallow arcs, inside the 300 x 64 mini board. */
function letterPos(i: number): { x: number; y: number } {
  const row = i < ROW_SIZE ? 0 : 1;
  const col = i % ROW_SIZE;
  const t = col / (ROW_SIZE - 1);
  const arch = Math.sin(t * Math.PI) * 6;
  return { x: 22 + t * (BOARD_W - 44), y: (row === 0 ? 22 : 50) - arch };
}

/** Where the planchette waits between teaser loops: between the two rows, centred. */
const TEASER_HOME = { x: BOARD_W / 2, y: 36 + 3 };

/** The letters of the word, in spelling order, that exist on the board. */
function spelledStops(word: string) {
  return Array.from(word.toUpperCase())
    .filter((ch) => ALPHABET.includes(ch))
    .map((ch) => ({ ch, ...letterPos(ALPHABET.indexOf(ch)) }));
}

/**
 * Mini board. At rest it shows the final state: letters lit, planchette on the last letter, word shown.
 * The loop (hop, light, fade) is CSS only, switched on by `.home[data-motion="on"]` in HomeScreen.css.
 */
function MiniBoard({ word, plan }: { word: string; plan: ReturnType<typeof buildTeaser> }) {
  const lit = new Set(Array.from(word.toUpperCase()));
  const last = Array.from(word.toUpperCase())
    .reverse()
    .find((ch) => ALPHABET.includes(ch));
  const rest = last ? letterPos(ALPHABET.indexOf(last)) : { x: BOARD_W - 20, y: BOARD_H - 6 };
  return (
    <svg className="preview__board" viewBox={`0 0 ${BOARD_W} ${BOARD_H}`} aria-hidden="true" focusable="false">
      {Array.from(ALPHABET).map((ch, i) => {
        const p = letterPos(i);
        return (
          <text
            key={ch}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="middle"
            className={lit.has(ch) ? "preview__letter preview__letter--lit" : "preview__letter"}
          >
            {ch}
          </text>
        );
      })}
      {Array.from(plan.litAt.keys()).map((ch) => {
        const p = letterPos(ALPHABET.indexOf(ch));
        return (
          <text
            key={`cover-${ch}`}
            x={p.x}
            y={p.y}
            textAnchor="middle"
            dominantBaseline="middle"
            className="preview__letter preview__letter-cover"
            data-letter={ch}
          >
            {ch}
          </text>
        );
      })}
      <g className="preview__planchette" transform={`translate(${rest.x} ${rest.y + 3})`}>
        <g className="preview__planchette-sway">
          <path
            d="M0 -13 C9 -7 14 1 13 9 C12 15 7 17 0 17 C-7 17 -12 15 -13 9 C-14 1 -9 -7 0 -13 Z"
            className="preview__planchette-body"
          />
          <circle cx="0" cy="3" r="5" className="preview__planchette-lens" />
        </g>
      </g>
    </svg>
  );
}

function FlameIcon() {
  return (
    <svg aria-hidden="true" width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round">
      <path d="M12 3c1 3 5 5 5 10a5 5 0 0 1-10 0c0-2 1-3.5 2-4.5.3 1.8 1.2 2.8 2.4 3C11 9 11 6 12 3z" />
    </svg>
  );
}

/**
 * Sample Evidence Challenge on the hero (Req 4.6, 4.7). Everything shown comes from the Featured_Case
 * bundle and its precomputed answers: the verdict word from the Answer_Index, the answer card from the
 * full-variant answer, the teaser lines from `teaserLines`.
 */
export function PreviewCard({ bundle, index }: PreviewCardProps) {
  const { answerIndex, loader } = useMorgueData();
  const bundleId = bundle?.bundleId ?? null;
  const [answers, setAnswers] = useState<ReadonlyMap<string, PrecomputedAnswer>>(new Map());
  const [settled, setSettled] = useState(false);

  const entries = useMemo(
    () => (bundleId === null ? [] : answerIndex.filter((e) => e.bundleId === bundleId)),
    [answerIndex, bundleId],
  );
  const fullEntry = entries.find((e) => e.removedEvidenceId === null);

  useEffect(() => {
    let cancelled = false;
    setAnswers(new Map());
    setSettled(false);
    void Promise.all(entries.map((e) => loader.loadAnswer(e.file).catch(() => null))).then((results) => {
      if (cancelled) return;
      const loaded = new Map<string, PrecomputedAnswer>();
      results.forEach((r, i) => {
        if (r && r.ok) loaded.set(entries[i]!.file, r.value);
      });
      setAnswers(loaded);
      setSettled(true);
    });
    return () => {
      cancelled = true;
    };
  }, [entries, loader]);

  const fullAnswer = fullEntry ? answers.get(fullEntry.file) : undefined;
  const claim = fullAnswer ? headlineClaim(fullAnswer.answer.claims) : undefined;
  const quote = claim?.citations[0];
  const lines = useMemo(
    () =>
      bundle === null || bundleId === null
        ? []
        : teaserLines(
            answerIndex,
            bundleId,
            (file) => answers.get(file),
            TEASER_EXTRA_EVIDENCE_ID,
            (id) => burnedVerdictLevel(bundle, id),
          ),
    [answerIndex, bundle, bundleId, answers],
  );
  const heading = index === undefined ? "DRAWER" : `DRAWER ${String(index + 1).padStart(3, "0")}`;
  const plan = useMemo(
    () => buildTeaser(spelledStops(fullEntry?.verdict ?? ""), TEASER_HOME),
    [fullEntry?.verdict],
  );
  const ready = bundle !== null && fullEntry !== undefined && fullAnswer !== undefined;

  return (
    <article className="preview" aria-label="Sample case preview">
      <div className="preview__head">
        <span className="preview__drawer">{bundle ? heading : "No case loaded"}</span>
        <span className="preview__handle" aria-hidden="true" />
        {bundle ? <span className="preview__ns">{bundle.namespace}</span> : null}
      </div>
      {ready ? (
        <>
          <div
            className="preview__board-wrap"
            data-teaser-cycle-ms={plan.cycleMs}
            style={{ "--teaser-cycle": `${plan.cycleMs}ms` } as CSSProperties}
          >
            <style>{plan.css}</style>
            <div className="preview__yesno" aria-hidden="true">
              <span>YES</span>
              <span>NO</span>
            </div>
            <MiniBoard word={fullEntry.verdict} plan={plan} />
            <div className="preview__word">
              <span className="preview__verdict" style={{ fontSize: `${previewWordSize(fullEntry.verdict)}px` }}>
                {fullEntry.verdict}
              </span>
              <span className="preview__goodbye" aria-hidden="true">
                GOOD BYE
              </span>
            </div>
          </div>
          <div className="preview__paper">
            <div className="preview__pod">{bundle.pod.name}</div>
            <div className="preview__question">{fullAnswer.answer.question}</div>
            {claim ? (
              <>
                <p className="preview__claim">{claim.text}</p>
                {quote ? (
                  <p className="preview__cite">
                    <span className="preview__id">{quote.evidenceId}</span>{" "}
                    <mark className="preview__quote">{quote.quote}</mark>
                  </p>
                ) : null}
                <span className={`preview__level preview__level--${claim.level}`}>{claim.level}</span>
              </>
            ) : (
              <p className="preview__claim">The spirits are silent.</p>
            )}
          </div>
          {lines.length > 0 ? (
            <ul className="preview__burns" aria-label="Teaser lines">
              {lines.map((line) => (
                <li key={line.evidenceId}>
                  <FlameIcon />
                  <span>{formatTeaserLine(line)}</span>
                </li>
              ))}
            </ul>
          ) : null}
        </>
      ) : (
        <p className="preview__empty">
          {bundle && !settled ? "The spirits are gathering…" : "The spirits could not compute a sample for this case."}
        </p>
      )}
    </article>
  );
}
