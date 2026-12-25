export type CatalogStat = {
  label: string;
  /** null: the figure could not be read. It is shown as unknown, never as 0. */
  value: string | null;
  note?: string;
};

/** The figures under the band. */
export default function CatalogStats({ label, unknown, items }: { label: string; unknown: string; items: CatalogStat[] }) {
  return (
    <ul className="cat-stats" aria-label={label} data-count={items.length}>
      {items.map((s) => (
        <li key={s.label}>
          {s.value === null ? <b data-none>{unknown}</b> : <b>{s.value}</b>}
          <span>{s.label}</span>
          {s.value !== null && s.note && <small>{s.note}</small>}
        </li>
      ))}
    </ul>
  );
}
