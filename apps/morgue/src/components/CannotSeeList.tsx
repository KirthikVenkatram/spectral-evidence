import "./Parchment.css";

export interface CannotSeeListProps {
  items: readonly string[];
}

/** 8.9: dashed card listing every cannotEstablish entry, or the fixed empty text. */
export function CannotSeeList({ items }: CannotSeeListProps) {
  if (items.length === 0) {
    return <p className="cannot-see cannot-see--empty">The spirits cannot see: nothing recorded as missing</p>;
  }
  return (
    <section className="cannot-see">
      <h3 className="cannot-see__heading">The spirits can't see</h3>
      <ul className="cannot-see__list">
        {items.map((item, i) => (
          <li key={`${i}:${item}`}>{item}</li>
        ))}
      </ul>
    </section>
  );
}
