import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { EmptyState } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { createServiceClient } from "@/lib/supabase/server";
import CatalogBookCell from "../../_components/CatalogBookCell";

type Exception = { kind: string; message: string; bookId?: string; barcode?: string | null };
type Book = { id: string; slug: string; title: string; author: string | null; cover_url: string | null; category: string | null; is_active: boolean };

const KINDS = [
  "barcode_conflict", "missing_biblio", "record_not_in_koha", "copy_not_in_koha", "record_emptied", "regrouped", "description_replaced",
] as const;
type Kind = (typeof KINDS)[number];
const known = (kind: string): kind is Kind => (KINDS as readonly string[]).includes(kind);
const SERIOUS: string[] = ["barcode_conflict", "missing_biblio"];

/** What the sync could not decide by itself, for a librarian to look at. */
export default async function KohaProblems({
  exceptions,
  total,
  kind,
  canEdit,
}: {
  exceptions: Exception[];
  total: number;
  /** Show one kind of problem only (?kind=). */
  kind: string;
  canEdit: boolean;
}) {
  const t = await getTranslations("adminCatalog.kohaSync");
  const nf = numberFormat(await getLocale());
  const word = (k: string) => (known(k) ? t(`problem.${k}.name`) : k);

  const kinds = [...new Set(exceptions.map((e) => e.kind))].sort((a, b) => Number(SERIOUS.includes(b)) - Number(SERIOUS.includes(a)));
  const active = kinds.includes(kind) ? kind : "";
  const shown = active ? exceptions.filter((e) => e.kind === active) : exceptions;

  const ids = [...new Set(shown.map((e) => e.bookId).filter((v): v is string => !!v))].slice(0, 200);
  const { data } = ids.length
    ? await createServiceClient().from("catalog_books").select("id, slug, title, author, cover_url, category, is_active").in("id", ids)
    : { data: [] };
  const books = new Map(((data ?? []) as Book[]).map((b) => [b.id, b]));

  return (
    <section className="cat-part" aria-labelledby="koha-look-heading">
      <h2 id="koha-look-heading">{t("lookTitle")}</h2>
      <p className="adm-meta">{t("lookNote")}</p>
      {exceptions.length === 0 ? (
        <EmptyState title={t("lookEmptyTitle")} description={t("lookEmptyBody")} />
      ) : (
        <>
          {kinds.length > 1 && (
            <nav className="cat-attention cat-attention--kinds" aria-label={t("kinds")}>
              <Link href="/admin/catalogs/koha-sync" scroll={false} aria-current={active ? undefined : "true"}>
                {t("allKinds")} <b>{nf.format(exceptions.length)}</b>
              </Link>
              {kinds.map((k) => (
                <Link key={k} href={`/admin/catalogs/koha-sync?kind=${k}`} scroll={false} aria-current={active === k ? "true" : undefined}>
                  {word(k)} <b>{nf.format(exceptions.filter((e) => e.kind === k).length)}</b>
                </Link>
              ))}
            </nav>
          )}
          <ul className="cat-problems">
            {shown.map((e) => {
              const book = e.bookId ? books.get(e.bookId) : undefined;
              return (
                <li key={`${e.kind}|${e.bookId ?? ""}|${e.barcode ?? ""}|${e.message}`}>
                  <div>
                    {book ? (
                      <CatalogBookCell
                        book={{ title: book.title, author: book.author, cover: book.cover_url, seed: book.slug, category: book.category, listed: book.is_active }}
                      />
                    ) : (
                      e.barcode && (
                        <>
                          <div className="adm-title cat-code">{e.barcode}</div>
                          <div className="adm-meta">{t("barcode")}</div>
                        </>
                      )
                    )}
                  </div>
                  <div>
                    <div className={`adm-word ${SERIOUS.includes(e.kind) ? "adm-word--bad" : "adm-word--wait"}`}>{word(e.kind)}</div>
                    {known(e.kind) && <p>{t(`problem.${e.kind}.todo`)}</p>}
                    {/* The sync's own sentence, with the numbers. It is stored in English. */}
                    <p className="adm-meta" lang="en">{e.message}</p>
                  </div>
                  <div>
                    {canEdit && e.bookId && (
                      <Link href={`/admin/catalogs/edit/${e.bookId}`} className="adm-link" aria-label={book ? t("openTitle", { title: book.title }) : undefined}>
                        {t("open")}
                      </Link>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
          {total > exceptions.length && (
            <p className="cat-hint">{t("firstOf", { n: nf.format(exceptions.length), total: nf.format(total) })}</p>
          )}
        </>
      )}
    </section>
  );
}
