"use client";

import { useTranslations } from "next-intl";
import { LICENSE_OPTIONS } from "@/lib/book-utils";
import { BOOK_LANGUAGES } from "@/lib/books/language";
import TagInput from "@/components/ui/core/TagInput";
import {
  Field,
  FormSection,
  FormSelect,
  FIELD_GRID_CLASS,
  LABEL_CLASS,
  TEXTAREA_CLASS,
} from "@/components/admin/kit/form";
import type { FieldErrors, Initial, SelectField } from "./types";

/**
 * The fields of the book. They stay uncontrolled: the form reads them from its
 * FormData, on every input for the live panels and again on submit. The lists
 * fire no input event, so they report through `onSelect`.
 */
export default function DetailsSections({
  initial,
  categories,
  departments,
  errors,
  disabled,
  onSelect,
  pagesRef,
  detecting,
  detectedPages,
}: {
  initial: Initial;
  categories: string[];
  departments: string[];
  errors: FieldErrors;
  disabled: boolean;
  onSelect: (field: SelectField, value: string) => void;
  pagesRef: React.RefObject<HTMLInputElement | null>;
  detecting: boolean;
  detectedPages: number | null;
}) {
  const t = useTranslations("adminEbooks.edit.details");
  const tf = useTranslations("adminForm");

  /* A record that holds something else keeps it until someone changes it. */
  const known = BOOK_LANGUAGES as readonly string[];
  const languages = [
    ...(initial.language && !known.includes(initial.language)
      ? [{ value: initial.language, label: initial.language }]
      : []),
    ...BOOK_LANGUAGES.map((value) => ({ value: value as string, label: tf(`language.${value}`) })),
  ];

  return (
    <>
      <FormSection title={t("title")} description={t("sub")}>
        <Field label={t("fieldTitle")} required error={errors.title}>
          {(p) => (
            <input
              {...p}
              name="title"
              defaultValue={initial.title}
              placeholder={t("titlePlaceholder")}
              disabled={disabled}
            />
          )}
        </Field>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("author")} required error={errors.author}>
            {(p) => (
              <input
                {...p}
                name="author"
                defaultValue={initial.author}
                placeholder={t("authorPlaceholder")}
                disabled={disabled}
              />
            )}
          </Field>
          <FormSelect
            name="language"
            label={t("language")}
            required
            options={languages}
            defaultValue={initial.language}
            onChange={(value) => onSelect("language", value)}
            error={errors.language}
            disabled={disabled}
          />
          <FormSelect
            name="category"
            label={t("category")}
            required
            options={categories}
            defaultValue={initial.category}
            onChange={(value) => onSelect("category", value)}
            error={errors.category}
            disabled={disabled}
          />
          <FormSelect
            name="department"
            label={t("department")}
            required
            options={departments}
            defaultValue={initial.department}
            onChange={(value) => onSelect("department", value)}
            error={errors.department}
            disabled={disabled}
          />
        </div>
      </FormSection>

      <FormSection title={t("publication")} description={t("publicationSub")}>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("publisher")}>
            {(p) => <input {...p} name="publisher" defaultValue={initial.publisher} disabled={disabled} />}
          </Field>
          <Field label={t("year")}>
            {(p) => (
              <input
                {...p}
                name="year"
                type="number"
                min="1900"
                max="2099"
                defaultValue={initial.year}
                disabled={disabled}
              />
            )}
          </Field>
          <Field label={t("isbn")}>
            {(p) => <input {...p} name="isbn" defaultValue={initial.isbn} disabled={disabled} />}
          </Field>
          <Field
            label={t("pages")}
            hint={
              detecting ? t("detecting") : detectedPages ? t("detected", { count: detectedPages }) : undefined
            }
          >
            {(p) => (
              <input
                {...p}
                ref={pagesRef}
                name="pages"
                type="number"
                min="1"
                defaultValue={initial.pages}
                disabled={disabled}
              />
            )}
          </Field>
          <FormSelect
            name="license"
            label={t("license")}
            options={LICENSE_OPTIONS.map(({ value }) => ({
              value,
              label: tf(`license.${value || "none"}` as "license.none"),
            }))}
            /* A stored "unknown" reads as "not specified", and an empty choice
               leaves the stored value as it is. */
            defaultValue={LICENSE_OPTIONS.some((o) => o.value === initial.license) ? initial.license : ""}
            onChange={(value) => onSelect("license", value)}
            disabled={disabled}
            className="af-wide"
          />
        </div>
      </FormSection>

      <FormSection title={t("about")} description={t("aboutSub")}>
        <Field label={t("summary")} hint={t("summaryHint")}>
          {(p) => (
            <textarea
              {...p}
              className={`${TEXTAREA_CLASS} resize-y`}
              name="summary"
              rows={5}
              defaultValue={initial.summary}
              disabled={disabled}
            />
          )}
        </Field>
        {/* TagInput names its own box, so this is not a <label>. */}
        <div>
          <span className={LABEL_CLASS}>{t("keywords")}</span>
          <TagInput
            name="tags"
            defaultTags={initial.tags}
            disabled={disabled}
            placement="top"
            placeholder={t("keywordsPlaceholder")}
          />
        </div>
      </FormSection>
    </>
  );
}
