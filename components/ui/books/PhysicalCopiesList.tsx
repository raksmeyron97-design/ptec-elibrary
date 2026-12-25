import type { CatalogCopy } from "@/app/(admin)/admin/(protected)/catalogs/copy-actions";
import { getTranslations } from 'next-intl/server';

// The word carries the status; its colour only repeats it.
const STATUS_TONE: Record<string, string> = {
  available: "bkp-good",
  checked_out: "bkp-out",
  on_loan: "bkp-out",
  lost: "bkp-bad",
  damaged: "bkp-bad",
};

export default async function PhysicalCopiesList({
  copies,
  className,
}: {
  copies: CatalogCopy[];
  /** The book page's section class. */
  className: string;
}) {
  const [t, tBook] = await Promise.all([getTranslations('physical'), getTranslations('bookDetail')]);

  if (!copies || copies.length === 0) return null;

  const STATUS_LABELS: Record<string, string> = {
    available:   tBook('onTheShelf'),
    checked_out: tBook('borrowed'),
    on_loan:     tBook('borrowed'),
    lost:        t('lost'),
    damaged:     t('damaged'),
    on_order:    t('onOrder'),
  };

  return (
    <section id="copies" aria-labelledby="copies-heading" className={className}>
      <h2 id="copies-heading">{tBook('inTheLibrary')}</h2>
      <p>{tBook('printedCopies', { count: copies.length })}</p>

      <ul className="bkp-copies">
        {copies.map((copy) => {
          const statusLabel = STATUS_LABELS[copy.status] ?? copy.status;
          const location = [copy.holding_library, copy.shelf_location]
            .filter(Boolean)
            .join(' · ');

          return (
            <li key={copy.id}>
              <strong>{copy.call_number || copy.barcode}</strong>
              <span>{[copy.call_number && copy.barcode, location].filter(Boolean).join(' · ')}</span>
              <span className={STATUS_TONE[copy.status]}>{statusLabel}</span>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
