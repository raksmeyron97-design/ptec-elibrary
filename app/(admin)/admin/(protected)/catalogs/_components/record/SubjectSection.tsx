"use client";
// Category, department, DDC and shelf: the same four fields when a record is
// added and when it is edited.

import { useTranslations } from "next-intl";
import { Field, FormSection, FIELD_GRID_CLASS } from "@/components/admin/kit/form";

export default function SubjectSection({
  values,
  errors,
  categories,
  kohaOwned = false,
  children,
}: {
  values?: { category: string | null; department: string | null; ddc: string | null; shelf_location: string | null };
  errors: Record<string, string>;
  /** Suggestions only: a new category may be typed. */
  categories: string[];
  /** Koha derives department and call number from its copies, so they are read here. */
  kohaOwned?: boolean;
  children?: React.ReactNode;
}) {
  const t = useTranslations("adminCatalog.form");
  const tk = useTranslations("adminCatalog.koha");
  const locked = { readOnly: kohaOwned, "aria-readonly": kohaOwned || undefined };
  return (
    <FormSection title={t("section.subject")} description={t("section.subjectHint")}>
      <div className={FIELD_GRID_CLASS}>
        <Field label={t("category")} htmlFor="f-category" error={errors.category}>
          {(p) => (
            <>
              <input {...p} name="category" list="cat-list" defaultValue={values?.category ?? ""} placeholder={t("categoryPlaceholder")} />
              <datalist id="cat-list">
                {categories.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </>
          )}
        </Field>
        <Field label={t("department")} htmlFor="f-department" error={errors.department} hint={kohaOwned ? tk("derivedFromKoha") : undefined}>
          {(p) => <input {...p} {...locked} name="department" defaultValue={values?.department ?? ""} placeholder={kohaOwned ? undefined : t("departmentPlaceholder")} />}
        </Field>
        {/* Side by side, because they are easily mixed up: one says what the
            book is about, the other where the object stands. */}
        <Field label={t("ddc")} htmlFor="f-ddc" error={errors.ddc} hint={kohaOwned ? tk("derivedFromKoha") : t("ddcHint")}>
          {(p) => <input {...p} {...locked} name="ddc" defaultValue={values?.ddc ?? ""} placeholder="372.7 BIL" />}
        </Field>
        <Field label={t("shelfLocation")} htmlFor="f-shelf" error={errors.shelf_location} hint={t("shelfHint")}>
          {(p) => <input {...p} name="shelf_location" defaultValue={values?.shelf_location ?? ""} placeholder="A-3-12" />}
        </Field>
      </div>
      {children}
    </FormSection>
  );
}
