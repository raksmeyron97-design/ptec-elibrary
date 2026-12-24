"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, ExternalLink, Pencil } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import type { DuplicateCompareField } from "@/lib/admin/duplicate-review";
import { formatFileSize } from "@/lib/admin/ebooks-shared";
import type { UIBook, UIGroup } from "./DuplicateGroupCard";

type Fact = { key: string; field?: DuplicateCompareField; value: string; note?: string };

/**
 * The records side by side, one column each, with the values that disagree in
 * bold brown. "Same title, same author, same year" also describes six volumes
 * of one textbook; the page counts are what tells them apart.
 */
export default function RecordCompare({
  group,
  keptId,
  pending,
  retiringId,
  onKeep,
  onRetire,
}: {
  group: UIGroup;
  keptId: string;
  pending: boolean;
  retiringId: string | null;
  onKeep: (id: string) => void;
  onRetire: (book: UIBook) => void;
}) {
  const t = useTranslations("adminDuplicates");
  const nf = numberFormat(useLocale());
  const differs = new Set<DuplicateCompareField>(group.comparison.differ);

  const factsOf = (book: UIBook): Fact[] => [
    { key: "author", field: "author", value: book.author ?? "–" },
    { key: "year", field: "year", value: book.year ? String(book.year) : "–" },
    { key: "isbn", field: "isbn", value: book.isbn ?? t("meta.noIsbn") },
    { key: "pages", field: "pages", value: book.pages ? nf.format(book.pages) : "–" },
    {
      key: "fileSize",
      field: "fileSize",
      value: book.fileSizeKb ? formatFileSize(book.fileSizeKb) : "–",
      note: book.hasHash ? t("meta.hashed") : t("meta.noHash"),
    },
    { key: "added", value: book.createdLabel ?? "–" },
    { key: "url", value: `/books/${book.slug}` },
  ];

  return (
    <fieldset disabled={pending} className="ebk-compare-wrap">
      <legend className="sr-only">{t("canonical.legend")}</legend>
      <ComparisonLine group={group} />
      {/* A group can hold many records; they then scroll sideways. */}
      <div className="ebk-compare-scroll">
        <div className="ebk-compare" style={{ "--records": group.books.length } as React.CSSProperties}>
          {/* The column of labels. Each record carries its own for a phone and
              for screen readers. */}
          <div className="ebk-compare-labels" aria-hidden="true">
            <span>{t("canonical.legend")}</span>
            <span />
            {factsOf(group.books[0]).map((fact) => (
              <span key={fact.key}>{t(`compare.${fact.key}`)}</span>
            ))}
            <span />
          </div>
          <ul role="list" aria-label={t("canonical.legend")}>
            {group.books.map((book, index) => {
              const kept = book.id === keptId;
              return (
                <li key={book.id} data-kept={kept || undefined}>
                  <label className="ebk-keep">
                    <input
                      type="radio"
                      name={`canonical-${group.key}`}
                      value={book.id}
                      checked={kept}
                      onChange={() => onKeep(book.id)}
                      aria-label={t("canonical.keepThis", { title: book.title })}
                    />
                    <span>{kept ? t("canonical.badge") : t("canonical.duplicate")}</span>
                  </label>
                  <div className="ebk-doc">
                    <EbookCover coverUrl={book.coverUrl} title={book.title} size="large" />
                    <div>
                      <div className="adm-title" dir="auto">
                        {book.title}
                      </div>
                      {index === 0 && <div className="adm-meta">{t("canonical.suggested")}</div>}
                    </div>
                  </div>
                  <dl>
                    {factsOf(book).map((fact) => (
                      <div key={fact.key}>
                        <dt>{t(`compare.${fact.key}`)}</dt>
                        <dd dir="auto">
                          {fact.field && differs.has(fact.field) ? (
                            // Bold and said aloud, so colour is never alone.
                            <strong className="ebk-warn">
                              {fact.value}
                              <span className="sr-only">({t("comparison.differsSr")})</span>
                            </strong>
                          ) : (
                            fact.value
                          )}
                          {fact.note && <span className="adm-meta"> · {fact.note}</span>}
                        </dd>
                      </div>
                    ))}
                  </dl>
                  <div className="ebk-compare-actions">
                    <Link href={`/books/${book.slug}`} target="_blank" className="adm-link">
                      <ExternalLink aria-hidden="true" />
                      {t("view")}
                    </Link>
                    <Link href={`/admin/edit/${book.id}`} className="adm-link">
                      <Pencil aria-hidden="true" />
                      {t("edit")}
                    </Link>
                    {!kept && (
                      <button type="button" className="adm-link ebk-red" onClick={() => onRetire(book)}>
                        <ArrowRight aria-hidden="true" />
                        {pending && retiringId === book.id ? t("retireDialog.busy") : t("retire")}
                      </button>
                    )}
                  </div>
                </li>
              );
            })}
          </ul>
        </div>
      </div>
      <p className="ebk-group-note">{t("canonical.hint")}</p>
    </fieldset>
  );
}

/** What disagrees, what matches, and what no record says. "No ISBN to compare"
 *  and "the ISBNs match" are opposites, so the unknown is written out too. */
function ComparisonLine({ group }: { group: UIGroup }) {
  const t = useTranslations("adminDuplicates");
  const { differ, agree, unknown } = group.comparison;
  const items = [
    ...differ.map((field) => ({ kind: "differ" as const, field })),
    ...agree.map((field) => ({ kind: "agree" as const, field })),
    ...unknown.map((field) => ({ kind: "unknown" as const, field })),
  ];
  if (items.length === 0) return null;
  return (
    <div className="ebk-group-note">
      <span className="sr-only">{t("comparison.title")}</span>
      <ul className="ebk-dots">
        {items.map(({ kind, field }) => (
          <li key={field} className={kind === "differ" ? "ebk-warn" : undefined}>
            {t(`comparison.${kind}`, { field: t(`fields.${field}`) })}
          </li>
        ))}
      </ul>
    </div>
  );
}
