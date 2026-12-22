import type { ReactNode } from "react";
import { SECTION, SECTION_HEADING } from "./styles";

export type DetailsRow = {
  key: string;
  label: string;
  value: ReactNode;
  /** An identifier or address: may break anywhere rather than overflow. */
  mono?: boolean;
};

/**
 * Details: a record's reference table — one <dl>, label and value, a hairline
 * under each row. A caller passes null for a fact the record does not hold, so
 * the table never prints an empty row.
 */
export default function DetailsTable({
  heading,
  rows,
  id = "details",
  headingClassName = SECTION_HEADING,
}: {
  heading: string;
  rows: readonly (DetailsRow | null)[];
  id?: string;
  headingClassName?: string;
}) {
  const shown = rows.filter((r): r is DetailsRow => r != null);
  if (shown.length === 0) return null;
  const headingId = `${id}-heading`;

  return (
    <section id={id} aria-labelledby={headingId} className={SECTION}>
      <h2 id={headingId} className={headingClassName}>
        {heading}
      </h2>
      <dl className="mt-3 text-[15px] leading-[1.6] lg:text-[14.5px]">
        {shown.map((row) => (
          <div
            key={row.key}
            className="border-b border-divider py-2.5 last:border-b-0 sm:grid sm:grid-cols-[180px_minmax(0,1fr)] sm:gap-x-4 sm:py-[11px]"
          >
            <dt className="text-[13px] text-text-muted sm:text-[14.5px]">{row.label}</dt>
            <dd className={`min-w-0 text-text-heading ${row.mono ? "[overflow-wrap:anywhere]" : "break-words"}`}>{row.value}</dd>
          </div>
        ))}
      </dl>
    </section>
  );
}
