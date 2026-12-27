import { catalogAvailabilityIsLive } from "@/lib/catalogs/availability-live";

/**
 * "This availability is not live" — shown wherever the public catalogue states
 * how many copies can be borrowed, until CATALOG_AVAILABILITY_LIVE=on (lib/catalogs/availability-live.ts).
 *
 * A figure like "2 of 3 available" reads as a fact about the shelf. While loans
 * are recorded in another system it is only a fact about this database, and a
 * reader who crosses town on the strength of it deserves to have been told.
 */
export default function CatalogAvailabilityNotice({
  text,
  plain = false,
  className = "",
}: {
  text: string;
  /** No box of its own, for inside a card. */
  plain?: boolean;
  className?: string;
}) {
  if (catalogAvailabilityIsLive()) return null;
  return (
    <p
      className={`flex items-start gap-2 leading-relaxed ${
        plain ? "text-[13.5px] text-text-body" : "rounded-xl border border-info-line bg-info-soft px-3 py-2 text-[12px] text-info-text"
      } ${className}`}
    >
      <svg className="mt-0.5 h-3.5 w-3.5 shrink-0" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth={2} aria-hidden>
        <circle cx="12" cy="12" r="10" />
        <path d="M12 16v-4M12 8h.01" strokeLinecap="round" />
      </svg>
      <span>{text}</span>
    </p>
  );
}
