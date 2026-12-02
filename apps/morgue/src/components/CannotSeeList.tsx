import "./Parchment.css";

export interface CannotSeeListProps {
  items: readonly string[];
}

/** 5.7, 5.8: one item per cannotEstablish entry, or the fixed empty text. */
export function CannotSeeList({ items }: CannotSeeListProps) {
  if (items.length === 0) {
    return <p className="cannot-see cannot-see--empty">The spirits cannot see: nothing recorded as missing</p>;
  }
  return (
    <section className="cannot-see">
      <h3 className="cannot-see__heading">The spirits cannot see:</h3>
      <ul className="cannot-see__list">
        {items.map((item, i) => (
          <li key={`${i}:${item}`}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
