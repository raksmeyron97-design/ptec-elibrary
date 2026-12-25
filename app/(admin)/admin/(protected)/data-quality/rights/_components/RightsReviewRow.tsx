"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import DashCover from "@/components/admin/dashboard/DashCover";
import { useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { confirmBookRights } from "@/app/actions/book-rights";
import { RIGHTS_BASES } from "@/lib/books/rights";
import { FormSelect, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";

export type UIRightsRow = {
  bookId: string;
  title: string;
  coverUrl: string | null;
  slug: string | null;
  publisher: string | null;
  author: string | null;
  isbn: string | null;
  published: boolean;
  basis: string | null;
  draftBasis: string | null;
  draftSource: string | null;
  evidence: string | null;
};

/** One book: what a rule proposed, and the basis a librarian confirms. */
export default function RightsReviewRow({ row }: { row: UIRightsRow }) {
  const t = useTranslations("adminDataQuality.rights");
  const toast = useToast();
  const router = useRouter();
  const allowed = useCan("books.rights.review");
  const [basis, setBasis] = useState(row.basis ?? row.draftBasis ?? "unknown");
  const [evidence, setEvidence] = useState(row.evidence ?? "");
  const [pending, startTransition] = useTransition();
  const evidenceId = useId();

  function confirm() {
    startTransition(async () => {
      const result = await confirmBookRights({ bookId: row.bookId, basis, evidence });
      if (result.success) {
        toast.success(t("toast.confirmed"));
        router.refresh();
      } else {
        toast.error(t(`errors.${result.code}`));
      }
    });
  }

  const facts = [
    row.author && `${t("fact.author")}: ${row.author}`,
    row.publisher && `${t("fact.publisher")}: ${row.publisher}`,
    row.isbn && `ISBN ${row.isbn}`,
  ].filter(Boolean);

  return (
    <li>
      <DashCover coverUrl={row.coverUrl} seed={row.bookId} />
      <div className="min-w-0">
        <h2 className="adm-title" dir="auto">
          <Link href={`/admin/edit/${row.bookId}`}>{row.title}</Link>
        </h2>
        {facts.length > 0 && <p className="ains-facts">{facts.map((fact) => <span key={String(fact)}>{fact}</span>)}</p>}
        <p className="ains-facts">
          {row.basis && (
            <b className="adm-word adm-word--ok">
              {t("confirmedLabel")}: {t(`basis.${row.basis}`)}
            </b>
          )}
          {row.draftBasis && (
            <span>
              <b className="adm-word adm-word--go">
                {t("draftLabel")}: {t(`basis.${row.draftBasis}`)}
              </b>
              {row.draftSource ? ` (${t(`source.${row.draftSource.replace("rule:", "")}`)})` : ""}
            </span>
          )}
          {!row.published && <span>{t("unpublished")}</span>}
        </p>

        {allowed && (
          <div className="ains-form" style={{ "--ains-cols": "minmax(0, 14rem) minmax(0, 1fr) auto" } as React.CSSProperties}>
            <FormSelect
              name=""
              label={t("basisLabel")}
              value={basis}
              onChange={setBasis}
              options={RIGHTS_BASES.map((b) => ({ value: b, label: t(`basis.${b}`) }))}
            />
            <div>
              <label htmlFor={evidenceId} className={LABEL_CLASS}>
                {t("evidenceLabel")}
              </label>
              <input
                id={evidenceId}
                type="text"
                value={evidence}
                maxLength={2000}
                onChange={(e) => setEvidence(e.target.value)}
                placeholder={t("evidencePlaceholder")}
                className={INPUT_CLASS}
              />
            </div>
            <button type="button" onClick={confirm} disabled={pending} className={`adm-btn ${row.basis ? "" : "adm-btn--main"}`}>
              {row.basis ? t("actions.update") : t("actions.confirm")}
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
