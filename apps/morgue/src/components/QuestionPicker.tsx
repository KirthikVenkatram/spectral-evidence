import { useId } from "react";
import { useLocalMode } from "../data/LocalModeContext.js";
import "./QuestionPicker.css";

export const SUMMON_NAME = "Summon the answer";
export const NO_PRESET_TEXT = "No pre-computed question for this incident";

export interface QuestionPickerProps {
  bundleId: string;
  questions: readonly string[];
  selected: string | null;
  onSelect: (question: string) => void;
}

/**
 * The question controls of the Dial column (Req 7.1, 7.2). The input shows the selected question
 * and is read-only: only pre-computed questions can be answered. The chips are the choices.
 */
export function QuestionPicker({ bundleId, questions, selected, onSelect }: QuestionPickerProps) {
  const local = useLocalMode();
  const inputId = useId();
  const helpId = useId();
  if (questions.length === 0) return <p className="question-picker__none">{NO_PRESET_TEXT}</p>;
  return (
    <div className="question-picker">
      <label htmlFor={inputId} className="question-picker__label">
        Ask the spirits
      </label>
      <input
        id={inputId}
        className="question-picker__input"
        value={selected ?? ""}
        readOnly
        aria-readonly="true"
        aria-describedby={helpId}
      />
      <span id={helpId} className="visually-hidden">
        {local
          ? "Choose one of the questions below. The rules answer every question on your bundle."
          : "Choose one of the questions below. Only pre-computed questions can be answered."}
      </span>
      <fieldset className="question-picker__chips">
        <legend className="visually-hidden">Question the spirits</legend>
        {questions.map((q, i) => (
          <label key={q} className="question-picker__chip hit">
            <input
              type="radio"
              className="question-picker__radio"
              name={`question-${bundleId}`}
              value={q}
              checked={selected === q}
              onChange={() => onSelect(q)}
              onKeyDown={(e) => {
                if (e.key === "Enter") {
                  e.preventDefault();
                  onSelect(q);
                }
              }}
              data-testid={`question-${i}`}
            />
            <span className="question-picker__chip-text">{q}</span>
          </label>
        ))}
      </fieldset>
    </div>
  );
}
