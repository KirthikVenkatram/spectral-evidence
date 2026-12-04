import { burnedWording } from "../domain/burnedWording.js";
import "./CannotSeeList.css";

export interface CannotSeeListProps {
  items: readonly string[];
}

/** Decorative eye-off icon (Seance.dc.html blind section). */
function EyeOffIcon() {
  return (
    <svg
      className="cannot-see__icon"
      aria-hidden="true"
      focusable="false"
      width="18"
      height="18"
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth="1.8"
      strokeLinecap="round"
      strokeLinejoin="round"
    >
      <path d="M3 3l18 18" />
      <path d="M10.6 5.1A10 10 0 0 1 12 5c6 0 9.5 7 9.5 7a17 17 0 0 1-3 3.8M6.6 6.6A17 17 0 0 0 2.5 12S6 19 12 19a9.6 9.6 0 0 0 5.4-1.6" />
    </svg>
  );
}

/** 10.9: dashed box listing every cannotEstablish entry, or the fixed empty text. */
export function CannotSeeList({ items }: CannotSeeListProps) {
  if (items.length === 0) {
    return <p className="cannot-see cannot-see--empty">The spirits cannot see: nothing recorded as missing</p>;
  }
  return (
    <section className="cannot-see" aria-labelledby="cannot-see-title">
      <h3 id="cannot-see-title" className="cannot-see__heading">
        <EyeOffIcon />
        The spirits can't see
      </h3>
      <ul className="cannot-see__list">
        {items.map((item, i) => (
          <li key={`${i}:${item}`}>{burnedWording(item)}</li>
        ))}
      </ul>
    </section>
  );
}
