import type { CatalogCopy } from "@/app/(admin)/admin/(protected)/catalogs/copy-actions";
import { getTranslations } from 'next-intl/server';

// A status is a word and a coloured dot — never colour alone — drawn from the
// site's status tokens so it holds in both themes.
const STATUS_DOT: Record<string, string> = {
  available:   "bg-success",
  checked_out: "bg-warning",
  lost:        "bg-danger",
  damaged:     "bg-danger",
  on_order:    "bg-info",
};

export default async function PhysicalCopiesList({
  copies,
  className = "mt-10 border-t border-divider pt-8",
}: {
  copies: CatalogCopy[];
  /** The section's spacing — the book page draws its sections on hairlines. */
  className?: string;
}) {
  const t = await getTranslations('physical');

  if (!copies || copies.length === 0) return null;

  const STATUS_LABELS: Record<string, string> = {
    available:   t('available'),
    checked_out: t('checkedOut'),
    lost:        t('lost'),
    damaged:     t('damaged'),
    on_order:    t('onOrder'),
  };

  return (
    <section id="copies" className={`scroll-mt-28 lg:scroll-mt-8 ${className}`}>
      <h2 className="text-[18px] font-semibold text-text-heading">
        {t('physicalCopies', { count: copies.length })}
      </h2>

      <ul className="mt-4 max-w-[720px]">
        {copies.map((copy) => {
          const dot = STATUS_DOT[copy.status] ?? STATUS_DOT.available;
          const statusLabel = STATUS_LABELS[copy.status] ?? copy.status;
          const location = [copy.holding_library, copy.shelf_location]
            .filter(Boolean)
            .join(' · ');

          return (
            <li
              key={copy.id}
              className="flex flex-wrap items-baseline justify-between gap-x-6 gap-y-1 border-b border-divider py-3 last:border-0"
            >
              <div className="min-w-0">
                {copy.call_number && (
                  <p className="text-[14px] font-semibold text-text-heading">{copy.call_number}</p>
                )}
                {(copy.barcode || location) && (
                  <p className="mt-0.5 text-[13px] text-text-muted">
                    {[copy.barcode, location].filter(Boolean).join(' · ')}
                  </p>
                )}
              </div>
              <span className="inline-flex items-center gap-2 text-[13px] font-medium text-text-body">
                <span className={`h-2 w-2 rounded-full ${dot}`} aria-hidden="true" />
                {statusLabel}
              </span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
