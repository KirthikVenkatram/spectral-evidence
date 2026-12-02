/** Total time budget for spelling any Verdict_Word (Requirement 8.4). */
export const SPELLING_BUDGET_MS = 2000;

/** Preferred pause per letter for short words. */
const MAX_STEP_DELAY_MS = 300;

/** One Planchette move. */
export interface LetterStep {
  letter: string;
  delayMs: number;
}

/**
 * One step per character of the word, in order, evenly paced.
 * The sum of all delays never exceeds SPELLING_BUDGET_MS.
 */
export function spellPath(verdictWord: string): LetterStep[] {
  const letters = Array.from(verdictWord);
  if (letters.length === 0) return [];
  const delayMs = Math.min(
    MAX_STEP_DELAY_MS,
    Math.floor(SPELLING_BUDGET_MS / letters.length),
  );
  return letters.map((letter) => ({ letter, delayMs }));
}

/** The word the board spells for an answer. Silent answers spell "SILENT". */
export function verdictWord(answer: { verdict: string; silent: boolean }): string {
  return answer.silent ? "SILENT" : answer.verdict;
}
