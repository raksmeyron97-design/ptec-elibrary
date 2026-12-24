"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { Pencil } from "lucide-react";
import { ContextPanel } from "@/components/admin/kit/form";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import PreflightPanel from "@/components/admin/books/PreflightPanel";
import { CoverBox } from "@/components/admin/books/form/CoverField";
import type { PreflightReport } from "@/lib/books/upload-preflight";

export type RecentBook = {
  id: string;
  title: string;
  slug: string;
  cover_url?: string | null;
  authors?: { name: string | null } | null;
  book_files?: { file_size_kb: number | null }[] | null;
};

/** Beside the upload form: how the book will look, whether it may be sent, and
 *  the last books that were added. */
export default function UploadAside({
  preview,
  preflight,
  recentBooks,
}: {
  preview: {
    cover: string | null;
    title: string;
    author: string;
    category: string;
    /** Year, language and pages, already worded. */
    facts: string;
  };
  preflight: PreflightReport;
  recentBooks: RecentBook[];
}) {
  const t = useTranslations("adminUpload.single");
  return (
    <>
      <ContextPanel title={t("preview.title")} hint={t("preview.hint")}>
        <div className="bkf-preview">
          <CoverBox src={preview.cover} alt="" empty={t("noCover")} />
          <div>
            {preview.category && <p className="bkf-cat">{preview.category}</p>}
            <p className="adm-title">{preview.title || t("preview.untitled")}</p>
            {preview.author && <p className="adm-meta">{preview.author}</p>}
            {preview.facts && <p className="adm-meta">{preview.facts}</p>}
          </div>
        </div>
      </ContextPanel>

      <PreflightPanel report={preflight} />

      <ContextPanel title={t("recentUploads")} hint={t("recentUploadsSub")}>
        {recentBooks.length > 0 ? (
          <ul className="bkf-recent -mt-3">
            {recentBooks.map((book) => {
              const kb = book.book_files?.[0]?.file_size_kb;
              return (
                <li key={book.id}>
                  <EbookCover coverUrl={book.cover_url ?? null} title={book.title} className="h-14 w-10" />
                  <div>
                    <p className="adm-title">{book.title}</p>
                    <p className="adm-meta">
                      {book.authors?.name ?? t("noAuthor")}
                      {kb ? ` · ${(kb / 1024).toFixed(1)} MB` : ""}
                    </p>
                  </div>
                  <Link
                    href={`/admin/edit/${book.id}`}
                    className="adm-act"
                    aria-label={t("editBook", { title: book.title })}
                    title={t("editRecent")}
                  >
                    <Pencil aria-hidden="true" />
                  </Link>
                </li>
              );
            })}
          </ul>
        ) : (
          <p className="adm-meta">{t("noBooks")}</p>
        )}
      </ContextPanel>
    </>
  );
}
