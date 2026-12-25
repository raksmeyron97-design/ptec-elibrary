"use client";

import { useId, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import DashCover from "@/components/admin/dashboard/DashCover";
import { useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { FormSelect, INPUT_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import { confirmBookClassification } from "@/app/actions/book-classification";
import { RESOURCE_TYPES } from "@/lib/books/classification/draft";

export type UIClassificationRow = {
  bookId: string;
  title: string;
  coverUrl: string | null;
  status: "none" | "draft" | "confirmed";
  rule: string | null;
  resourceType: string | null;
  gradeFrom: number | null;
  gradeTo: number | null;
  partNo: number | null;
};

const toNum = (v: string): number | null => (v.trim() === "" ? null : Number(v));

/** One book: the draft (or the confirmed values), editable, then confirmed. */
export default function ClassificationRow({ row }: { row: UIClassificationRow }) {
  const t = useTranslations("adminDataQuality.classification");
  const toast = useToast();
  const router = useRouter();
  const allowed = useCan("books.classification.review");
  const [type, setType] = useState(row.resourceType ?? "");
  const [from, setFrom] = useState(row.gradeFrom?.toString() ?? "");
  const [to, setTo] = useState(row.gradeTo?.toString() ?? "");
  const [part, setPart] = useState(row.partNo?.toString() ?? "");
  const [pending, startTransition] = useTransition();
  const ids = { from: useId(), to: useId(), part: useId() };

  function confirm() {
    const gradeFrom = toNum(from);
    // A single grade is typed once; "to" defaults to it.
    const gradeTo = toNum(to) ?? gradeFrom;
    startTransition(async () => {
      const result = await confirmBookClassification({
        bookId: row.bookId,
        resourceType: type || null,
        gradeFrom,
        gradeTo,
        partNo: toNum(part),
      });
      if (result.success) {
        toast.success(t("toast.confirmed"));
        router.refresh();
      } else {
        toast.error(t(`errors.${result.code}`));
      }
    });
  }

  return (
    <li>
      <DashCover coverUrl={row.coverUrl} seed={row.bookId} />
      <div className="min-w-0">
        <h2 className="adm-title" dir="auto">
          <Link href={`/admin/edit/${row.bookId}`}>{row.title}</Link>
        </h2>
        <p className="ains-facts">
          <b className={`adm-word adm-word--${row.status === "confirmed" ? "ok" : "go"}`}>
            {row.status === "confirmed" ? t("confirmedLabel") : t("draftLabel")}
          </b>
          {row.rule && <span>{t("ruleLabel", { rule: row.rule })}</span>}
        </p>
        {allowed && (
          <div className="ains-form" style={{ "--ains-cols": "minmax(11rem, 17rem) 5.5rem 5.5rem 5.5rem auto 1fr" } as React.CSSProperties}>
            <FormSelect
              name=""
              label={t("typeLabel")}
              value={type}
              onChange={setType}
              options={[{ value: "", label: t("typeNone") }, ...RESOURCE_TYPES.map((rt) => ({ value: rt, label: t(`type.${rt}`) }))]}
            />
            {(
              [
                [ids.from, t("gradeFromLabel"), from, setFrom, 0, 12],
                [ids.to, t("gradeToLabel"), to, setTo, 0, 12],
                [ids.part, t("partLabel"), part, setPart, 1, 99],
              ] as const
            ).map(([id, label, value, set, min, max]) => (
              <div key={id}>
                <label htmlFor={id} className={LABEL_CLASS}>
                  {label}
                </label>
                <input
                  id={id}
                  type="number"
                  min={min}
                  max={max}
                  inputMode="numeric"
                  value={value}
                  onChange={(e) => set(e.target.value)}
                  className={INPUT_CLASS}
                />
              </div>
            ))}
            <button type="button" onClick={confirm} disabled={pending} className={`adm-btn ${row.status === "confirmed" ? "" : "adm-btn--main"}`}>
              {row.status === "confirmed" ? t("actions.update") : t("actions.confirm")}
            </button>
          </div>
        )}
      </div>
    </li>
  );
}
