"use client";

import { useTranslations } from "next-intl";
import { ContextPanel } from "@/components/admin/kit/form";
import { CoverBox } from "@/components/admin/books/form/CoverField";
import { SITE_URL } from "@/lib/seo/site";

const STATES = [
  "published",
  "draft",
  "pending_review",
  "needs_review",
  "in_review",
  "changes_requested",
  "rejected",
  "archived",
] as const;

const TONE: Partial<Record<(typeof STATES)[number], string>> = {
  published: "adm-word--ok",
  rejected: "adm-word--bad",
  draft: "",
  archived: "",
};

/** Beside the files and the fields: the cover, where the book stands, and on
 *  the details tab how it reads in a search result. */
export default function EditAside({
  book,
  status,
  verified,
  pdf,
  search,
}: {
  book: { cover: string | null; title: string; author: string; category: string; facts: string };
  status: string;
  verified: boolean;
  pdf: { present: boolean; detail: string };
  /** Only on the details tab. */
  search?: { slug: string; summary: string };
}) {
  const t = useTranslations("adminEbooks.edit");
  const state = STATES.find((known) => known === status);

  return (
    <>
      <ContextPanel title={t("context.statusTitle")}>
        <div className="bkf-preview">
          <CoverBox src={book.cover} alt="" empty={t("context.noCover")} />
          <div>
            {book.category && <p className="bkf-cat">{book.category}</p>}
            <p className="adm-title">{book.title || t("context.untitled")}</p>
            {book.author && <p className="adm-meta">{book.author}</p>}
            {book.facts && <p className="adm-meta">{book.facts}</p>}
          </div>
        </div>
        <ul className="bkf-facts mt-5">
          <li>
            <span>{t("context.status")}</span>
            <span className={`adm-word ${(state && TONE[state]) ?? "adm-word--wait"}`}>
              {state ? t(`state.${state}`) : status}
            </span>
          </li>
          <li>
            <span>{t("context.checked")}</span>
            <span className={verified ? "adm-word adm-word--ok" : undefined}>
              {verified ? t("context.verified") : t("context.unverified")}
            </span>
          </li>
          <li>
            <span>PDF</span>
            <span className={pdf.present ? undefined : "adm-word adm-word--bad"}>{pdf.detail}</span>
          </li>
        </ul>
        {!search && <p className="adm-meta mt-4">{t("context.replaceNote")}</p>}
      </ContextPanel>

      {search && (
        <ContextPanel title={t("context.previewTitle")} hint={t("context.previewHint")}>
          <div className="bkf-snippet">
            <p>
              {SITE_URL}/books/{search.slug || "…"}
            </p>
            <p>{book.title || t("context.untitled")}</p>
            <p className="line-clamp-3">{search.summary || t("context.noSummary")}</p>
          </div>
          <p className="adm-meta mt-3">{t("context.overrideNote")}</p>
        </ContextPanel>
      )}
    </>
  );
}
