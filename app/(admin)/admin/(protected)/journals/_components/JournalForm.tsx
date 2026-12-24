"use client";

import { useMemo, useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";

import { deleteJournal, updateJournal, type JournalErrorCode, type JournalInput } from "@/app/actions/journals";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import {
  Field,
  HINT_CLASS,
  LABEL_CLASS,
  Switch,
  TEXTAREA_CLASS,
  focusFirstInvalidAfterPaint,
  useDirtyGuard,
} from "@/components/admin/kit/form";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { isValidIssn } from "@/lib/seo/identifiers";
import type { Journal } from "@/lib/journals/types";
import type { JournalSuggestion } from "@/lib/journals/lookup";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { journalReadiness, type ReadinessCheckId } from "@/lib/journals/readiness";
import { JOURNALS_PATH } from "@/lib/journals/urls";
import {
  ACCESS_MODELS,
  COUNTRY_CODES,
  FREQUENCIES,
  INDEX_SERVICES,
  LANGUAGE_CODES,
  LICENSES,
  PEER_REVIEW_TYPES,
  countryCode,
  frequencyCode,
} from "@/lib/journals/vocab";
import CoverPicker, { uploadJournalCover, type CoverValue } from "./CoverPicker";
import IssnLookup from "./IssnLookup";
import { Fold, PAIR, SaveBar, Section } from "./FormParts";
import PublicPagePanel from "./PublicPagePanel";
import { SaveButton, useSavedTick } from "./motion";
import { DANGER, MUTED, PANEL, SECONDARY, SECTION_TITLE } from "./styles";

type FormState = Omit<JournalInput, "aliases" | "subjects" | "start_year" | "indexed_in"> & {
  aliases: string;
  subjects: string;
  start_year: string;
  indexed_in: string[];
};

function toState(j: Journal, shareNational: boolean | null): FormState {
  return {
    title: j.title,
    title_km: j.title_km ?? "",
    // Left unstated when nobody has said: the panel then asks for it, as the list does.
    title_km_source: j.title_km_source ?? "",
    short_title: j.short_title ?? "",
    slug: j.slug ?? "",
    code: j.code ?? "",
    aliases: (j.aliases ?? []).join("\n"),
    description: j.description ?? "",
    description_km: j.description_km ?? "",
    aims_scope: j.aims_scope ?? "",
    aims_scope_km: j.aims_scope_km ?? "",
    publisher_name: j.publisher_name ?? "",
    publisher_name_km: j.publisher_name_km ?? "",
    issn: j.issn ?? "",
    e_issn: j.e_issn ?? "",
    print_issn: j.print_issn ?? "",
    issn_l: j.issn_l ?? "",
    language: j.language ?? "",
    // Legacy free text that names a vocabulary entry ("United States",
    // "Monthly") loads as that entry; anything else is kept as typed.
    country: countryCode(j.country) ?? j.country ?? "",
    frequency: frequencyCode(j.frequency) ?? j.frequency ?? "",
    start_year: j.start_year ? String(j.start_year) : "",
    subjects: (j.subjects ?? []).join("\n"),
    website_url: j.website_url ?? "",
    author_guidelines_url: j.author_guidelines_url ?? "",
    editorial_board_url: j.editorial_board_url ?? "",
    contact_email: j.contact_email ?? "",
    cover_url: j.cover_url ?? "",
    access_model: j.access_model ?? "",
    default_license: j.default_license ?? "",
    peer_review: j.peer_review ?? "",
    indexed_in: j.indexed_in ?? [],
    metadata_source: j.metadata_source ?? "",
    is_published: j.is_published,
    is_indexable: j.is_indexable,
    share_national: shareNational ?? undefined,
  };
}

function readinessOf(form: FormState, coverUrl: string | null, articleCount: number) {
  return journalReadiness({
    title: form.title,
    title_km: form.title_km || null,
    title_km_source: form.title_km_source === "official" || form.title_km_source === "library_translation" ? form.title_km_source : null,
    issn: form.issn || null,
    e_issn: form.e_issn || null,
    print_issn: form.print_issn || null,
    publisher_name: form.publisher_name || null,
    description: form.description || null,
    access_model: (form.access_model || null) as Journal["access_model"],
    peer_review: (form.peer_review || null) as Journal["peer_review"],
    indexed_in: form.indexed_in,
    language: form.language || null,
    country: form.country || null,
    frequency: form.frequency || null,
    website_url: form.website_url || null,
    cover_url: coverUrl,
    is_published: !!form.is_published,
    is_indexable: !!form.is_indexable,
    articleCount,
  });
}

const lines = (v: string) => v.split("\n").map((s) => s.trim()).filter(Boolean);

/** Where "Add …" on the Public page panel sends the librarian. */
const FIELD_OF_CHECK: Record<Exclude<ReadinessCheckId, "facts">, string> = {
  identity: "title",
  issn: "e_issn",
  publisher: "publisher_name",
  about: "description",
  access: "access_model",
  peerReview: "peer_review",
  indexing: `indexed_in-${INDEX_SERVICES[0].id}`,
  khmerTitleSource: "title_km_source-official",
  website: "website_url",
  cover: "cover_url",
};
const fieldId = (key: string) => `journal-${key}`;

/**
 * One journal's details. Every field except the title is optional, because
 * nothing may be invented: a journal with only a name renders only its name,
 * and the Public page panel says what is still missing. Registry facts arrive
 * through "Look up ISSN" as suggestions the librarian accepts field by field.
 * A new journal starts at NewJournal, which saves the draft this form opens.
 */
export default function JournalForm({
  initial,
  shareNational,
  publishedArticleCount = 0,
}: {
  initial: Journal;
  /** Null when this database cannot hold the setting yet; the switch is then left out. */
  shareNational: boolean | null;
  publishedArticleCount?: number;
}) {
  const t = useTranslations("adminJournals");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const allowed = useCan("journals.edit");
  const canDelete = useCan("journals.delete");
  const formRef = useRef<HTMLFormElement>(null);

  const [snapshot, setSnapshot] = useState(() => toState(initial, shareNational));
  const [form, setForm] = useState(snapshot);
  const [cover, setCover] = useState<CoverValue>({ url: initial.cover_url, file: null });
  const [coverSnapshot, setCoverSnapshot] = useState<string | null>(initial.cover_url);
  const [errors, setErrors] = useState<Partial<Record<keyof FormState, string>>>({});
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [confirmDelete, setConfirmDelete] = useState(false);
  const [deleting, setDeleting] = useState(false);
  const [savedTick, showSavedTick] = useSavedTick();

  const dirty = useMemo(
    () => JSON.stringify(form) !== JSON.stringify(snapshot) || !!cover.file || cover.url !== coverSnapshot,
    [form, snapshot, cover, coverSnapshot],
  );

  useDirtyGuard(dirty);

  const readiness = useMemo(
    () => readinessOf(form, cover.file ? "pending" : cover.url, publishedArticleCount),
    [form, cover, publishedArticleCount],
  );
  const savedReadiness = useMemo(
    () => readinessOf(snapshot, coverSnapshot, publishedArticleCount),
    [snapshot, coverSnapshot, publishedArticleCount],
  );

  const set = <K extends keyof FormState>(key: K, value: FormState[K]) => {
    setForm((f) => ({ ...f, [key]: value }));
    if (errors[key]) setErrors((e) => ({ ...e, [key]: undefined }));
  };

  function applySuggestion(values: JournalSuggestion, source: "crossref" | "issn_portal") {
    setForm((f) => ({
      ...f,
      ...(values.title !== undefined ? { title: values.title } : {}),
      ...(values.publisher_name !== undefined ? { publisher_name: values.publisher_name } : {}),
      ...(values.print_issn !== undefined ? { print_issn: values.print_issn } : {}),
      ...(values.e_issn !== undefined ? { e_issn: values.e_issn } : {}),
      ...(values.issn_l !== undefined ? { issn_l: values.issn_l } : {}),
      ...(values.country !== undefined ? { country: values.country } : {}),
      ...(values.subjects !== undefined ? { subjects: values.subjects.join("\n") } : {}),
      metadata_source: source,
    }));
  }

  function fieldForError(code: JournalErrorCode): keyof FormState | null {
    if (code === "errorTitleRequired") return "title";
    if (code === "errorSlug") return "slug";
    if (code === "errorDuplicate") return "title";
    if (code === "errorIssnInvalid") return "issn_l";
    return null;
  }

  function goTo(id: ReadinessCheckId) {
    const key = id === "facts" ? (["country", "language", "frequency"] as const).find((k) => !form[k]) ?? "country" : FIELD_OF_CHECK[id];
    const el = document.getElementById(fieldId(key));
    el?.scrollIntoView({ block: "center" });
    el?.focus({ preventScroll: true });
  }

  function discard() {
    setForm(snapshot);
    setCover({ url: coverSnapshot, file: null });
    setErrors({});
  }

  async function onSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    if (!allowed || phase !== "idle") return;
    if (!form.title.trim()) {
      setErrors({ title: t("errorTitleRequired") });
      focusFirstInvalidAfterPaint(() => formRef.current);
      return;
    }

    let coverUrl = cover.url;
    if (cover.file) {
      setPhase("uploading");
      try {
        coverUrl = await uploadJournalCover(cover.file);
      } catch (err) {
        setPhase("idle");
        // The old cover stays; the file stays selected so a retry is one click.
        toast.error(t("errorCoverUpload", { message: err instanceof Error ? err.message : String(err) }));
        return;
      }
    }

    setPhase("saving");
    const payload: JournalInput = {
      ...form,
      cover_url: coverUrl,
      aliases: lines(form.aliases),
      subjects: lines(form.subjects),
      indexed_in: form.indexed_in,
      start_year: form.start_year,
      metadata_source: form.metadata_source || "manual",
    };
    const result = await updateJournal(initial.id, payload);
    setPhase("idle");
    if (!result.ok) {
      const field = fieldForError(result.error);
      if (field) {
        setErrors({ [field]: t(result.error) });
        focusFirstInvalidAfterPaint(() => formRef.current);
      }
      toast.error(t(result.error));
      // A cover that did upload is kept in state, so a retry does not re-upload it.
      if (cover.file) setCover({ url: coverUrl, file: null });
      return;
    }
    toast.success(t("saved"));
    showSavedTick();
    setSnapshot(form);
    setCover({ url: coverUrl, file: null });
    setCoverSnapshot(coverUrl);
    router.refresh();
  }

  async function onDelete() {
    setDeleting(true);
    const result = await deleteJournal(initial.id);
    setDeleting(false);
    setConfirmDelete(false);
    if (!result.ok) {
      toast.error(t(result.error));
      return;
    }
    router.push("/admin/journals");
    router.refresh();
  }

  const disabled = !allowed || phase !== "idle";

  type TextKey = Exclude<keyof FormState, "indexed_in" | "is_published" | "is_indexable" | "share_national">;
  /** The language tag of a field that exists twice, visible at the end of its label row. */
  const lang = (l: "en" | "km" | undefined, label: string) =>
    l
      ? {
          label: (
            <>
              {label}
              <span className="sr-only"> ({l === "en" ? t("english") : t("khmer")})</span>
            </>
          ),
          labelSuffix: (
            <span className="text-[13px] text-text-muted" lang={l} aria-hidden="true">
              {l === "en" ? t("english") : t("khmer")}
            </span>
          ),
        }
      : { label };

  const text = (
    key: TextKey,
    label: string,
    opts: { required?: boolean; hint?: string; type?: string; inputMode?: "numeric"; placeholder?: string; lang?: "en" | "km" } = {},
  ) => (
    <Field {...lang(opts.lang, label)} htmlFor={fieldId(key)} required={opts.required} hint={opts.hint} error={errors[key]}>
      {(p) => (
        <input
          {...p}
          type={opts.type ?? "text"}
          inputMode={opts.inputMode}
          placeholder={opts.placeholder}
          lang={opts.lang}
          className={`${p.className} max-sm:text-base`}
          value={form[key] ?? ""}
          disabled={disabled}
          onChange={(ev) => set(key, ev.target.value)}
        />
      )}
    </Field>
  );
  const issnField = (key: "e_issn" | "print_issn" | "issn" | "issn_l", label: string) =>
    text(key, label, { hint: form[key]?.trim() && !isValidIssn(form[key]) ? t("fieldIssnHint") : undefined });

  const area = (key: TextKey, label: string, opts: { hint?: string; lang?: "en" | "km"; rows?: number } = {}) => (
    <Field {...lang(opts.lang, label)} htmlFor={fieldId(key)} hint={opts.hint} error={errors[key]}>
      {(p) => (
        <textarea
          {...p}
          rows={opts.rows ?? 5}
          lang={opts.lang}
          className={`${TEXTAREA_CLASS} max-sm:text-base${p["aria-invalid"] ? " border-danger" : ""}`}
          value={form[key] ?? ""}
          disabled={disabled}
          onChange={(ev) => set(key, ev.target.value)}
        />
      )}
    </Field>
  );

  /** A closed list; a stored value outside the list is kept as its own option. */
  const select = (key: TextKey, label: string, options: { value: string; label: string }[]) => {
    const value = form[key] ?? "";
    const known = value === "" || options.some((o) => o.value === value);
    const all = [
      { value: "", label: t("notStated") },
      ...(known ? [] : [{ value, label: t("keepCurrent", { value }) }]),
      ...options,
    ];
    return (
      <Field label={label} htmlFor={fieldId(key)} error={errors[key]}>
        <SearchableSelect
          menuClassName="adm-menu"
          id={fieldId(key)}
          name={key}
          options={all}
          value={value}
          onChange={(v) => set(key, v)}
          disabled={disabled}
          ariaLabel={`${label}: ${all.find((o) => o.value === value)?.label ?? ""}`}
          chevron="down"
          searchPlaceholder={t("searchOptions")}
          searchLabel={t("searchIn", { field: label })}
          noResultsText={t("noOptions")}
        />
      </Field>
    );
  };

  const displayNames = (type: "language" | "region") => {
    try {
      return new Intl.DisplayNames([locale === "km" ? "km" : "en"], { type });
    } catch {
      return null;
    }
  };
  const langNames = displayNames("language");
  const regionNames = displayNames("region");
  const languageOptions = LANGUAGE_CODES.map((c) => ({ value: c, label: langNames?.of(c) ?? c }));
  // A code outside the shortlist (from a registry lookup) is still named, not "Keep: XX".
  const countryOptions = [
    ...COUNTRY_CODES.map((c) => ({ value: c, label: regionNames?.of(c) ?? c })),
    ...(form.country && /^[A-Z]{2}$/.test(form.country) && !(COUNTRY_CODES as readonly string[]).includes(form.country)
      ? [{ value: form.country, label: regionNames?.of(form.country) ?? form.country }]
      : []),
  ];

  return (
    <form ref={formRef} onSubmit={onSubmit} noValidate>
      <div className="grid gap-5 xl:grid-cols-[minmax(0,1fr)_280px] xl:items-start">
        <div className={`${PANEL} @container min-w-0 divide-y divide-divider`}>
          <Section title={t("sectionName")} hint={t("sectionNameHint")}>
            {text("title", t("fieldTitle"), { required: true, lang: "en" })}
            {text("title_km", t("fieldTitle"), { lang: "km" })}
            {form.title_km?.trim() && (
              <fieldset>
                <legend className={LABEL_CLASS}>{t("fieldTitleKmSource")}</legend>
                <div className="flex flex-wrap gap-x-7">
                  {(["official", "library_translation"] as const).map((v) => (
                    <label key={v} className="inline-flex min-h-11 items-center gap-2.5 text-sm text-text-body">
                      <input
                        id={fieldId(`title_km_source-${v}`)}
                        type="radio"
                        name="title_km_source"
                        value={v}
                        className="focus-field h-4 w-4 accent-admin-accent"
                        checked={form.title_km_source === v}
                        disabled={disabled}
                        onChange={() => set("title_km_source", v)}
                      />
                      {v === "official" ? t("titleKmOfficial") : t("titleKmTranslation")}
                    </label>
                  ))}
                </div>
                <p className={HINT_CLASS}>{t("fieldTitleKmSourceHint")}</p>
              </fieldset>
            )}
            <Field label={t("pageAddress")} required htmlFor={fieldId("slug")} hint={t("pageAddressHint")} error={errors.slug}>
              {(p) => (
                <span
                  className={`focus-shell flex h-11 overflow-hidden rounded-lg border bg-bg-surface shadow-sm ${
                    errors.slug ? "border-danger" : "border-divider hover:border-border-strong"
                  }`}
                >
                  <span className="flex items-center border-r border-divider bg-paper px-3 text-sm text-text-muted" aria-hidden="true">
                    {`${JOURNALS_PATH}/`}
                  </span>
                  <input
                    id={p.id}
                    required
                    aria-invalid={p["aria-invalid"]}
                    aria-describedby={p["aria-describedby"]}
                    className="min-w-0 flex-1 bg-transparent px-3 text-sm outline-none disabled:opacity-60 max-sm:text-base"
                    value={form.slug}
                    spellCheck={false}
                    autoComplete="off"
                    disabled={disabled}
                    onChange={(ev) => set("slug", ev.target.value)}
                  />
                </span>
              )}
            </Field>
            <Fold title={t("foldNames")} hint={t("foldNamesHint", { count: lines(form.aliases).length })}>
              <div className={PAIR}>
                {text("short_title", t("fieldShortTitle"))}
                {text("code", t("fieldCode"))}
              </div>
              {area("aliases", t("fieldAliases"), { hint: t("fieldAliasesHint"), rows: 3 })}
            </Fold>
          </Section>

          <Section title={t("sectionIssn")} hint={t("sectionIssnHint")}>
            <div className={PAIR}>
              {issnField("e_issn", t("fieldEIssn"))}
              {issnField("print_issn", t("fieldPrintIssn"))}
            </div>
            <IssnLookup
              candidates={[form.e_issn, form.print_issn, form.issn, form.issn_l]}
              current={{
                title: form.title,
                publisher_name: form.publisher_name ?? "",
                print_issn: form.print_issn ?? "",
                e_issn: form.e_issn ?? "",
                issn_l: form.issn_l ?? "",
                country: form.country ?? "",
                subjects: lines(form.subjects),
              }}
              onApply={applySuggestion}
              disabled={disabled}
            />
            <div className={PAIR}>
              {text("publisher_name", t("fieldPublisher"), { lang: "en" })}
              {text("publisher_name_km", t("fieldPublisher"), { lang: "km" })}
              {select("country", t("fieldCountry"), countryOptions)}
              {select("language", t("fieldLanguage"), languageOptions)}
              {select(
                "frequency",
                t("fieldFrequency"),
                FREQUENCIES.map((f) => ({ value: f, label: t(`frequency.${f}`) })),
              )}
              {text("start_year", t("fieldStartYear"), { inputMode: "numeric" })}
            </div>
            {area("subjects", t("fieldSubjects"), { hint: t("fieldSubjectsHint"), rows: 3 })}
            <Fold title={t("foldIssn")} hint={t("foldIssnHint")} forceOpen={!!errors.issn_l}>
              <div className={PAIR}>
                {issnField("issn_l", t("fieldIssnL"))}
                {issnField("issn", t("fieldIssn"))}
              </div>
            </Fold>
          </Section>

          <Section title={t("sectionAbout")} hint={t("sectionAboutHint")}>
            <div className={PAIR}>
              {area("description", t("fieldDescription"), { lang: "en" })}
              {area("description_km", t("fieldDescription"), { lang: "km" })}
              {area("aims_scope", t("fieldAimsScope"), { lang: "en" })}
              {area("aims_scope_km", t("fieldAimsScope"), { lang: "km" })}
            </div>
          </Section>

          <Section title={t("sectionAccess")} hint={t("sectionAccessHint")}>
            <div className={PAIR}>
              {select("access_model", t("fieldAccessModel"), ACCESS_MODELS.map((m) => ({ value: m, label: t(`accessModel.${m}`) })))}
              {select("peer_review", t("fieldPeerReview"), PEER_REVIEW_TYPES.map((m) => ({ value: m, label: t(`peerReview.${m}`) })))}
            </div>
            {select(
              "default_license",
              t("fieldLicense"),
              LICENSES.map((l) => ({ value: l.id, label: l.name || t("licensePublisher") })),
            )}
            <fieldset>
              <legend className={LABEL_CLASS}>{t("fieldIndexedIn")}</legend>
              <div className="grid gap-x-4 @lg:grid-cols-2">
                {INDEX_SERVICES.map((s) => (
                  <label key={s.id} className="inline-flex min-h-11 items-center gap-2.5 text-sm text-text-body sm:min-h-9">
                    <input
                      id={fieldId(`indexed_in-${s.id}`)}
                      type="checkbox"
                      className="focus-field h-4 w-4 rounded border-divider accent-admin-accent"
                      checked={form.indexed_in.includes(s.id)}
                      disabled={disabled}
                      onChange={(e) =>
                        set("indexed_in", e.target.checked ? [...form.indexed_in, s.id] : form.indexed_in.filter((x) => x !== s.id))
                      }
                    />
                    {s.name}
                  </label>
                ))}
              </div>
            </fieldset>
          </Section>

          <Section title={t("sectionLinks")} hint={t("sectionLinksHint")}>
            {text("website_url", t("fieldWebsite"), { type: "url", placeholder: "https://" })}
            <div className={PAIR}>
              {text("author_guidelines_url", t("fieldAuthorGuidelines"), { type: "url", placeholder: "https://" })}
              {text("editorial_board_url", t("fieldEditorialBoard"), { type: "url", placeholder: "https://" })}
            </div>
            {text("contact_email", t("fieldEmail"), { type: "email" })}
            <CoverPicker id={fieldId("cover_url")} label={t("fieldCover")} value={cover} onChange={setCover} disabled={disabled} />
          </Section>

          {canDelete && (
            <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
              <p className={MUTED}>{t("deleteNote")}</p>
              <button type="button" className={DANGER} disabled={phase !== "idle"} onClick={() => setConfirmDelete(true)}>
                {t("deleteJournal")}
              </button>
            </div>
          )}
        </div>

        <aside className="grid min-w-0 gap-5 md:max-xl:grid-cols-2 md:max-xl:items-start">
          <section aria-labelledby="journal-visibility" className={`${PANEL} p-5`}>
            <h2 id="journal-visibility" className={SECTION_TITLE}>
              {t("sectionVisibility")}
            </h2>
            <div className="mt-3 space-y-4">
              <Switch
                variant="row"
                checked={!!form.is_published}
                onChange={(v) => set("is_published", v)}
                label={t("fieldPublished")}
                description={t("fieldPublishedHint")}
                disabled={disabled}
              />
              <Switch
                variant="row"
                checked={!!form.is_indexable}
                onChange={(v) => set("is_indexable", v)}
                label={t("fieldIndexable")}
                description={t(`indexingState.${readiness.indexing}`)}
                disabled={disabled}
              />
              {form.share_national !== undefined && (
                <Switch
                  variant="row"
                  checked={form.share_national}
                  onChange={(v) => set("share_national", v)}
                  label={t("fieldShare")}
                  description={t("fieldShareHint")}
                  disabled={disabled}
                />
              )}
            </div>
          </section>
          <PublicPagePanel readiness={readiness} saved={savedReadiness} onAdd={goTo} />
        </aside>
      </div>

      {allowed && (
        <div className="sticky bottom-4 z-30 mt-5 xl:mr-[300px]">
          <SaveBar dirty={dirty}>
            {dirty && (
              <button type="button" className={SECONDARY} disabled={phase !== "idle"} onClick={discard}>
                {t("discard")}
              </button>
            )}
            <SaveButton label={t("saveChanges")} uploading={t("uploadingCover")} phase={phase} saved={savedTick && !dirty} disabled={!dirty} />
          </SaveBar>
        </div>
      )}

      <ConfirmDialog
        open={confirmDelete}
        title={t("deleteJournal")}
        description={
          <>
            <strong>{initial.title}</strong>: {t("deleteConfirm")}
          </>
        }
        confirmLabel={t("deleteJournal")}
        busy={deleting}
        onCancel={() => setConfirmDelete(false)}
        onConfirm={onDelete}
      />
    </form>
  );
}
