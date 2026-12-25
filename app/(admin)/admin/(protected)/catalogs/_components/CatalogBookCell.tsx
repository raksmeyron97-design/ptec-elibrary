"use client";

import { useCallback, useState } from "react";
import { useTranslations } from "next-intl";
import BookTitle from "./BookTitle";
import CatalogCover from "./CatalogCover";

/** Cover, full title, author. Staff should see a cover problem, so it is said in words. */
export default function CatalogBookCell({
  book,
}: {
  book: {
    title: string;
    author: string | null;
    isbn?: string | null;
    cover: string | null;
    seed: string;
    category: string | null;
    listed: boolean;
  };
}) {
  const t = useTranslations("adminCatalog.list");
  const [broken, setBroken] = useState(false);
  const onBroken = useCallback(() => setBroken(true), []);
  return (
    <div className="cat-book">
      <CatalogCover coverUrl={book.cover} seed={book.seed} category={book.category} onBroken={onBroken} />
      <div>
        <BookTitle title={book.title} />
        <div className="cat-author">{book.author ?? t("noAuthor")}</div>
        {book.isbn && <div className="adm-meta">ISBN {book.isbn}</div>}
        {!book.listed && <div className="adm-word adm-word--bad">{t("unlisted")}</div>}
        {broken && <div className="adm-word adm-word--bad">{t("brokenCover")}</div>}
      </div>
    </div>
  );
}
