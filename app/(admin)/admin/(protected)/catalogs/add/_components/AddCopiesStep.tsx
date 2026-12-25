"use client";
// Step three: the record exists, now the books on the shelf. With Koha writing
// (Phase 5) the copies are added in Koha, so this step only says so.

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { PageHeader } from "@/components/admin/kit";
import { StickyActionBar, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY } from "@/components/admin/kit/form";
import CopiesPanel from "../../_components/CopiesPanel";
import BookPreview from "../../_components/record/BookPreview";
import AddSteps from "./AddSteps";

export type SavedBook = {
  id: string;
  title: string;
  author: string;
  category: string;
  cover: string | null;
  shelf_location: string | null;
};

export default function AddCopiesStep({
  book,
  koha,
  onAnother,
}: {
  book: SavedBook;
  koha: { biblioId: number; addItemUrl: string | null } | null;
  onAnother: () => void;
}) {
  const t = useTranslations("adminCatalog.form");
  const tk = useTranslations("adminCatalog.koha");
  return (
    <div className="adm-page af-shell">
      <PageHeader
        breadcrumb={
          <Link href="/admin/catalogs" className="inline-flex items-center gap-2">
            <ArrowLeft className="h-4 w-4" aria-hidden="true" />
            {t("backToCatalog")}
          </Link>
        }
        title={t("addBookTitle")}
        actions={<AddSteps at="copies" />}
      />
      <BookPreview cover={book.cover} title={book.title} author={book.author} category={book.category}>
        <p role="status" className="ccf-ok">{koha ? tk("savedTitle") : t("savedLead")}</p>
      </BookPreview>

      {koha ? (
        <div className="af-note my-7">
          <p>{tk("savedBody", { id: koha.biblioId })}</p>
          {koha.addItemUrl ? (
            <div className="ccf-acts">
              <a href={koha.addItemUrl} target="_blank" rel="noopener noreferrer" className={BTN_PRIMARY}>{tk("addItemInKoha")}</a>
            </div>
          ) : (
            <p>{tk("addItemNoLink", { id: koha.biblioId })}</p>
          )}
        </div>
      ) : (
        <div className="mt-7">
          <CopiesPanel bookId={book.id} bookShelfLocation={book.shelf_location} initialCopies={[]} />
        </div>
      )}

      <StickyActionBar status={koha ? undefined : t("savedNotice")}>
        <button type="button" className={BTN_QUIET} onClick={onAnother}>{t("addAnother")}</button>
        {koha && <Link href={`/admin/catalogs/edit/${book.id}`} className={BTN_SECONDARY}>{tk("openRecord")}</Link>}
        <Link href="/admin/catalogs" className={BTN_PRIMARY}>{t("doneBackToCatalog")}</Link>
      </StickyActionBar>
    </div>
  );
}
