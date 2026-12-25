"use client";
// One possible-duplicate group (docs/CATALOG-REVIEW.md, Slice 6). Shows the
// evidence and the records side by side; the only write is "Keep them", a
// waiver per record, and taking it back. Nothing merges: opening a record is
// how a librarian fixes one, and "review later" is leaving the group here.

import { useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Check, Undo2 } from "lucide-react";
import { useToast } from "@/components/admin/kit";
import CatalogBookCell from "../../../_components/CatalogBookCell";
import { keepAsSeparateEditions, unwaiveCatalogTask } from "../../actions";

const FACTS = ["callNumber", "isbn", "year", "publisher", "copies", "language", "koha"] as const;
type Fact = (typeof FACTS)[number];

export type DuplicateRecord = {
  id: string;
  href: string;
  title: string;
  author: string | null;
  cover: string | null;
  seed: string;
  category: string | null;
  listed: boolean;
  facts: Record<Fact, string | null>;
  version: number;
  waived: boolean;
};

const LABEL: Record<Fact, "callNumber" | "isbn" | "year" | "publisher" | "copies" | "language" | "kohaRecord"> = {
  callNumber: "callNumber",
  isbn: "isbn",
  year: "year",
  publisher: "publisher",
  copies: "copies",
  language: "language",
  koha: "kohaRecord",
};
/** Two records always have two Koha numbers, and copies are counted, not compared. */
const NOT_COMPARED: Fact[] = ["copies", "koha"];

const TONE = { high: "", medium: "adm-word--wait", low: "adm-meta" };

export default function DuplicateGroupCard({
  confidence,
  signals,
  records,
  canReview,
}: {
  confidence: "high" | "medium" | "low";
  signals: string[];
  records: DuplicateRecord[];
  canReview: boolean;
}) {
  const t = useTranslations("adminCatalog.duplicates");
  const tu = useTranslations("adminCatalog.ui");
  const toast = useToast();
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  const waived = records.filter((r) => r.waived);
  const kept = waived.length === records.length;

  function report(refused: number, done: string) {
    if (refused) toast.warning(t("refused", { count: refused }));
    else toast.success(done);
    router.refresh();
  }

  function keep() {
    startTransition(async () => {
      const res = await keepAsSeparateEditions(records.map((r) => ({ id: r.id, version: r.version }))).catch(() => null);
      if (!res?.ok) toast.error(tu("failed"));
      else report(res.refused.length, t("kept"));
    });
  }

  function undo() {
    startTransition(async () => {
      let refused = 0;
      for (const r of waived) {
        const res = await unwaiveCatalogTask(r.id, r.version, "duplicate").catch(() => null);
        if (!res?.ok) refused += 1;
      }
      report(refused, t("undone"));
    });
  }

  return (
    <li className="cat-group">
      <div className="cat-group-why">
        <h2 className={TONE[confidence]}>{t(`group.${confidence}`)}</h2>
        <ul>
          {signals.map((s) => (
            <li key={s}>
              <Check aria-hidden="true" />
              {t.has(`signal.${s}`) ? t(`signal.${s}`) : s}
            </li>
          ))}
        </ul>
        {kept ? (
          <>
            <p className="adm-word adm-word--ok">{t("keptApart")}</p>
            {canReview && (
              <button type="button" className="adm-link" disabled={pending} onClick={undo}>
                <Undo2 aria-hidden="true" />
                {t("undo")}
              </button>
            )}
          </>
        ) : confidence === "low" ? (
          <p className="adm-meta">{t("weakHint")}</p>
        ) : (
          canReview && (
            <>
              <button type="button" className="adm-btn" disabled={pending} onClick={keep}>
                {t("keep", { count: records.length })}
              </button>
              <p className="adm-meta">{t("keepHint")}</p>
            </>
          )
        )}
      </div>

      <div className="cat-compare" tabIndex={records.length > 2 ? 0 : undefined} role="group" aria-label={t("compare")}>
        <table style={{ "--n": records.length } as React.CSSProperties}>
          <caption className="sr-only">{t("compare")}</caption>
          <thead>
            <tr>
              <th scope="col">
                <span className="sr-only">{t("fact")}</span>
              </th>
              {records.map((r) => (
                <th key={r.id} scope="col">
                  <CatalogBookCell book={r} />
                </th>
              ))}
            </tr>
          </thead>
          <tbody>
            {FACTS.map((fact) => {
              const differs = !NOT_COMPARED.includes(fact) && new Set(records.map((r) => r.facts[fact])).size > 1;
              return (
                <tr key={fact} data-differs={differs || undefined}>
                  <th scope="row">{LABEL[fact] === "isbn" ? "ISBN" : t(LABEL[fact])}</th>
                  {records.map((r) => (
                    <td key={r.id}>
                      {r.facts[fact] ?? <span className="cat-missing">{fact === "koha" ? t("notLinked") : t("missing")}</span>}
                    </td>
                  ))}
                </tr>
              );
            })}
            {canReview && (
              <tr>
                <td />
                {records.map((r) => (
                  <td key={r.id}>
                    <Link href={r.href} className="adm-link" aria-label={t("openTitle", { title: r.title })}>
                      {t("open")}
                    </Link>
                  </td>
                ))}
              </tr>
            )}
          </tbody>
        </table>
      </div>
    </li>
  );
}
