import "./FilterControl.css";

export type EvidenceFilter = "all" | "cited" | "missing";

const OPTIONS: ReadonlyArray<{ value: EvidenceFilter; label: string }> = [
  { value: "all", label: "All" },
  { value: "cited", label: "Cited" },
  { value: "missing", label: "Missing" },
];

export interface FilterControlProps {
  value: EvidenceFilter;
  onChange: (value: EvidenceFilter) => void;
  counts: Record<EvidenceFilter, number>;
}

/**
 * All / Cited / Missing segmented control (Req 6.1). View state only: it never touches the
 * Burned_Set, the Selected_Claim or the displayed answer. The count is shown beside the label and is part of the accessible name.
 */
export function FilterControl({ value, onChange, counts }: FilterControlProps) {
  return (
    <div role="group" aria-label="Filter" className="filter-control">
      {OPTIONS.map((o) => (
        <button
          key={o.value}
          type="button"
          className="filter-control__option hit"
          aria-pressed={value === o.value}
          onClick={() => onChange(o.value)}
        >
          {o.label}{" "}
          <span className="filter-control__count">{counts[o.value]}</span>
        </button>
      ))}
    </div>
  );
}
