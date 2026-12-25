"use client";

import { useTranslations } from "next-intl";
import { Plus, Trash2 } from "lucide-react";
import type { BilingualEntry, PathDifficulty, PathLanguage } from "@/app/actions/learning-paths";
import { FIELD_FULL_CLASS, FIELD_GRID_CLASS, Field, FormSelect, INPUT_CLASS } from "@/components/admin/kit/form";
import TagInput from "@/components/ui/core/TagInput";
import { SITE_URL } from "@/lib/seo/site";
import type { PathDraft } from "./path-editor";

const DIFFICULTIES: PathDifficulty[] = ["beginner", "intermediate", "advanced"];
const LANGUAGES: PathLanguage[] = ["en", "km", "both"];

export default function PathDetailsFields({
  draft: d,
  slug,
  errors,
  message,
  onPatch,
}: {
  draft: PathDraft;
  slug: string;
  /** Keys of the checks that failed. */
  errors: string[];
  message: (key: string) => string;
  onPatch: (next: Partial<PathDraft>) => void;
}) {
  const t = useTranslations("adminPaths.builder");
  const tPath = useTranslations("adminPaths");
  const errorOf = (key: string) => (errors.includes(key) ? message(key) : undefined);

  return (
    <>
      <div className="af-fields">
        <Field label={t("fields.titleEn")} required error={errorOf("noTitle")} hint={`${SITE_URL.replace(/^https?:\/\//, "")}/paths/${slug || "…"}`}>
          {(p) => <input {...p} value={d.title} onChange={(e) => onPatch({ title: e.target.value })} />}
        </Field>
        <Field label={t("fields.titleKm")}>
          {(p) => <input {...p} lang="km" value={d.titleKm} onChange={(e) => onPatch({ titleKm: e.target.value })} />}
        </Field>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("fields.descEn")}>
            {(p) => <textarea {...p} rows={3} value={d.description} onChange={(e) => onPatch({ description: e.target.value })} />}
          </Field>
          <Field label={t("fields.descKm")}>
            {(p) => <textarea {...p} lang="km" rows={3} value={d.descriptionKm} onChange={(e) => onPatch({ descriptionKm: e.target.value })} />}
          </Field>
        </div>
      </div>

      <section className="ct-rule" aria-labelledby="path-readers">
        <h2 id="path-readers" className="af-h mb-4">{t("readersTitle")}</h2>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("fields.audience")}>
            {(p) => <input {...p} value={d.audience} onChange={(e) => onPatch({ audience: e.target.value })} />}
          </Field>
          <Field label={t("fields.subject")}>
            {(p) => <input {...p} value={d.subject} onChange={(e) => onPatch({ subject: e.target.value })} />}
          </Field>
          <FormSelect
            name=""
            label={t("fields.difficulty")}
            value={d.difficulty}
            onChange={(v) => onPatch({ difficulty: v as PathDraft["difficulty"] })}
            options={[{ value: "", label: t("fields.none") }, ...DIFFICULTIES.map((v) => ({ value: v, label: tPath(`difficultyOpt.${v}`) }))]}
          />
          <FormSelect
            name=""
            label={t("fields.language")}
            value={d.language}
            onChange={(v) => onPatch({ language: v as PathDraft["language"] })}
            options={[{ value: "", label: t("fields.none") }, ...LANGUAGES.map((v) => ({ value: v, label: tPath(`language.${v}`) }))]}
          />
          <Field label={t("fields.estMinutes")} hint={t("fields.estMinutesHint")} error={errorOf("badDuration")}>
            {(p) => <input {...p} type="number" min={0} value={d.estimatedMinutes} onChange={(e) => onPatch({ estimatedMinutes: e.target.value })} />}
          </Field>
          <Field label={t("fields.tags")} htmlFor="path-tags" className={FIELD_FULL_CLASS}>
            <TagInput id="path-tags" name="" defaultTags={d.tags} onChange={(tags) => onPatch({ tags })} placeholder={t("fields.tagsHint")} />
          </Field>
        </div>
      </section>

      <Pairs title={t("outcomesTitle")} hint={t("pairsHint")} addLabel={t("addOutcome")} items={d.outcomes} onChange={(outcomes) => onPatch({ outcomes })} />
      <Pairs title={t("prereqTitle")} addLabel={t("addPrereq")} items={d.prerequisites} onChange={(prerequisites) => onPatch({ prerequisites })} />
    </>
  );
}

/** Short lines in both languages, English on the left and Khmer on the right. */
function Pairs({ title, hint, addLabel, items, onChange }: { title: string; hint?: string; addLabel: string; items: BilingualEntry[]; onChange: (items: BilingualEntry[]) => void }) {
  const t = useTranslations("adminPaths.builder");
  const set = (at: number, next: Partial<BilingualEntry>) => onChange(items.map((item, i) => (i === at ? { ...item, ...next } : item)));
  return (
    <section className="ct-rule" aria-label={title}>
      <h2 className="af-h">{title}</h2>
      {hint && <p className="af-sub">{hint}</p>}
      <ol className="ct-pairs">
        {items.map((item, i) => (
          <li key={i}>
            <span className="ct-counter">{i + 1}</span>
            <input className={INPUT_CLASS} value={item.en} placeholder={t("english")} aria-label={`${title}, ${t("english")} ${i + 1}`} onChange={(e) => set(i, { en: e.target.value })} />
            <input className={INPUT_CLASS} lang="km" value={item.km} placeholder={t("khmer")} aria-label={`${title}, ${t("khmer")} ${i + 1}`} onChange={(e) => set(i, { km: e.target.value })} />
            <button type="button" className="adm-act adm-act--danger" aria-label={`${t("remove")} ${i + 1}`} title={t("remove")} onClick={() => onChange(items.filter((_, j) => j !== i))}>
              <Trash2 aria-hidden="true" />
            </button>
          </li>
        ))}
      </ol>
      <button type="button" className="adm-link" onClick={() => onChange([...items, { en: "", km: "" }])}>
        <Plus aria-hidden="true" /> {addLabel}
      </button>
    </section>
  );
}
