// components/about/DdcTable.tsx
//
// The library's Dewey classes on /about/collection — ONE table. It replaces
// the old pair of a clickable bar "explorer" and a separate data table, which
// showed the same twelve numbers twice. Everything the explorer revealed on
// click (a class's scope, its share) is now simply in the row, so nothing
// needs a button and the whole table is readable with JavaScript off. It is a
// server component, so it costs nothing in the client bundle.
//
// Honest reporting the source data requires:
//   • DDC 800 appears TWICE in the library's records (literature/rhetoric and
//     fiction). Both rows are shown as supplied, the code marked with an
//     asterisk and explained in a footnote under the table, rather than one
//     being silently renumbered.
//   • School textbooks are not a Dewey class at all; the row says it is a
//     local grouping, so the total is not read as a total of Dewey classes.
//
// The share bar is decoration (`aria-hidden`): its value is the percentage
// printed beside it. Bars are scaled to the LARGEST class, not to 100%, so the
// differences between classes are visible rather than twelve slivers.

import { barWidth, formatNumber, localized, percentOf, type AboutLocale } from "@/lib/about/format";
import type { DdcCategory } from "@/lib/about/types";
import { Note, tableClass } from "./primitives";

export default function DdcTable({
  categories,
  locale,
  labels,
}: {
  categories: DdcCategory[];
  locale: AboutLocale;
  labels: {
    caption: string;
    code: string;
    category: string;
    titles: string;
    share: string;
    total: string;
    localGrouping: string;
    /** Footnote for the duplicated code, with `{code}` already filled in.
     *  Null when no class carries a conflict. */
    conflictNote: string | null;
  };
}) {
  const total = categories.reduce((sum, c) => sum + c.titles, 0);
  const max = categories.reduce((peak, c) => Math.max(peak, c.titles), 0);
  const share = (titles: number) => `${percentOf(titles, total).toFixed(1)}%`;

  return (
    <>
      <div className={tableClass.wrap}>
        <table className={tableClass.table}>
          <caption className="sr-only">{labels.caption}</caption>
          <thead>
            <tr>
              <th scope="col" className={`${tableClass.thCol} w-[3.5rem] sm:w-20`}>
                {labels.code}
              </th>
              <th scope="col" className={tableClass.thCol}>
                {labels.category}
              </th>
              <th scope="col" className={`${tableClass.thCol} text-right`}>
                {labels.titles}
              </th>
              <th scope="col" className={`${tableClass.thCol} w-[4.5rem] sm:w-36`}>
                {labels.share}
              </th>
            </tr>
          </thead>
          <tbody>
            {categories.map((category) => {
              const title = localized(category.title, locale);
              const scope = localized(category.scope, locale);
              return (
                <tr key={category.id}>
                  <td className={`${tableClass.td} font-record text-[17px] font-semibold tabular-nums text-brand`}>
                    {category.code}
                    {category.hasCodeConflict && <span aria-hidden="true">*</span>}
                  </td>
                  {/* The subject is the row's header cell — screen readers then
                      announce it with each figure in the row. */}
                  <th scope="row" className={tableClass.thRow}>
                    {title && (
                      <span lang={title.lang} className="about-wrap">
                        {title.text}
                      </span>
                    )}
                    {category.isLocalGrouping && (
                      <span className="text-[13px] font-normal text-text-muted"> · {labels.localGrouping}</span>
                    )}
                    {scope && (
                      <span lang={scope.lang} className={`${tableClass.sub} mt-0.5`}>
                        {scope.text}
                      </span>
                    )}
                  </th>
                  <td className={`${tableClass.td} text-right tabular-nums`}>
                    {formatNumber(category.titles, locale)}
                  </td>
                  <td className={tableClass.td}>
                    <span className="block text-[14px] tabular-nums text-text-muted">
                      {share(category.titles)}
                    </span>
                    <span aria-hidden="true" className="mt-1.5 block h-1 w-full rounded-full bg-divider/50">
                      <span
                        className="block h-full rounded-full bg-brand"
                        style={{ width: barWidth(category.titles, max) }}
                      />
                    </span>
                  </td>
                </tr>
              );
            })}
          </tbody>
          <tfoot>
            <tr className="font-semibold">
              <td className="py-3.5 pr-4" />
              <th scope="row" className="py-3.5 pr-4 text-left">
                {labels.total}
              </th>
              <td className="py-3.5 pr-4 text-right tabular-nums">{formatNumber(total, locale)}</td>
              <td className="py-3.5 text-[14px] tabular-nums">100%</td>
            </tr>
          </tfoot>
        </table>
      </div>
      {labels.conflictNote && <Note>* {labels.conflictNote}</Note>}
    </>
  );
}
