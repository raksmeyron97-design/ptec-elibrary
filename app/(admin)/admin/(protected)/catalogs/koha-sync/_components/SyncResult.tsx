import { getLocale, getTranslations } from "next-intl/server";
import { numberFormat } from "@/components/admin/dashboard/formatters";

const ROWS = [
  { key: "records", of: ["createRecords", "linkRecords", "updateRecords", "unlistRecords"] },
  { key: "copies", of: ["createCopies", "linkCopies", "updateCopies", "retireCopies"] },
] as const;
const COLUMNS = ["created", "linked", "updated", "gone"] as const;

/** What the last run changed, or what the preview says an apply would change. */
export default async function SyncResult({
  applied,
  note,
  counts,
  errors,
  errorsTotal,
}: {
  applied: boolean;
  note: string;
  counts: Record<string, number>;
  errors: string[];
  errorsTotal: number;
}) {
  const t = await getTranslations("adminCatalog.kohaSync");
  const nf = numberFormat(await getLocale());
  return (
    <section className="cat-part" id="koha-numbers" aria-labelledby="koha-numbers-heading">
      <h2 id="koha-numbers-heading">{applied ? t("didTitle") : t("wouldTitle")}</h2>
      <p className="adm-meta">{note}</p>
      <table className="cat-overview cat-overview--koha">
        <caption className="sr-only">{applied ? t("didTitle") : t("wouldTitle")}</caption>
        <thead>
          <tr>
            <th scope="col">
              <span className="sr-only">{t("what")}</span>
            </th>
            {COLUMNS.map((c) => (
              <th key={c} scope="col">{t(`column.${c}`)}</th>
            ))}
          </tr>
        </thead>
        <tbody>
          {ROWS.map((row) => (
            <tr key={row.key}>
              <th scope="row">{t(`row.${row.key}`)}</th>
              {row.of.map((count, i) => (
                <td key={count} data-label={t(`column.${COLUMNS[i]}`)}>{nf.format(counts[count] ?? 0)}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
      <p className="cat-hint">{t("nothingDeleted")}</p>
      {errorsTotal > 0 && (
        <div className="cat-errors">
          <p className="adm-word adm-word--bad">{t("errors", { count: errorsTotal, n: nf.format(errorsTotal) })}</p>
          <ul lang="en">
            {errors.map((e) => (
              <li key={e}>{e}</li>
            ))}
          </ul>
        </div>
      )}
    </section>
  );
}
