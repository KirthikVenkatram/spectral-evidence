import type { AnswerIndex } from "@spectral/schema";
import { presetQuestions } from "./presetQuestions.js";

/**
 * Questions offered for a bundle opened from a file when `presetQuestions` has none for its
 * `bundleId`. All of them lead to the Rules only state.
 */
export const GENERIC_QUESTIONS: readonly string[] = [
  "Why did it die?",
  "Was it the rollout?",
  "Is the node healthy?",
];

/** The bundle's own preset questions, or the generic list when it has none. */
export function questionsWithFallback(index: AnswerIndex, bundleId: string): string[] {
  const preset = presetQuestions(index, bundleId);
  return preset.length > 0 ? preset : [...GENERIC_QUESTIONS];
}
