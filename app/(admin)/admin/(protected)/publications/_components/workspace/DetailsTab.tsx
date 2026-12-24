"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";

import { checkPublicationSlugAvailable, deletePublication } from "@/app/actions/publications";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { Field, HINT_CLASS, SlugField, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import { ARTICLES_BASE_PATH } from "@/lib/journals/urls";
import { SITE_URL } from "@/lib/seo/site";
import { Fold, PAIR, Section } from "../../../journals/_components/FormParts";
import { DANGER, LINK, MUTED } from "../../../journals/_components/styles";
import AuthorshipEditor, { type AuthorshipRow } from "../AuthorshipEditor";
import { PHONE_TEXT, useLanguageLabel } from "./parts";
import { derivedSlug, type ScalarField, type Scalars } from "./shared";

const TYPES = ["article", "review", "account", "editorial"] as const;

/** Everything a doi.org address or "doi:" puts before the number. */
const DOI_PREFIX = /^\s*(?:(?:https?:\/\/)?(?:dx\.)?doi\.org\/|doi:\s*)/i;

export default function DetailsTab({
  publicationId,
  defaults,
  epoch,
  title,
  onTitle,
  slug,
  onSlug,
  authors,
  onAuthors,
  journalOptions,
  issues,
  markDirty,
  filledFrom,
  onOpenDoi,
  onDeleted,
}: {
  publicationId: string | null;
  /** What the plain fields open with. They keep their own text; the form reads them by name. */
  defaults: Scalars;
  /** Goes up when `defaults` changed, which remounts the plain fields. */
  epoch: number;
  title: string;
  onTitle: (value: string) => void;
  slug: string;
  onSlug: (value: string) => void;
  authors: AuthorshipRow[];
  onAuthors: (rows: AuthorshipRow[]) => void;
  journalOptions: string[];
  issues: Record<string, string>;
  markDirty: () => void;
  /** The DOI the fields were filled in from. */
  filledFrom: string | null;
  /** Set while the article is new: back to the DOI page. */
  onOpenDoi: (() => void) | null;
  onDeleted: () => void;
}) {
  const t = useTranslations("adminArticles.form");
  const tj = useTranslations("adminJournals");
  const languageLabel = useLanguageLabel();

  const input = (
    name: ScalarField,
    label: string,
    opts: { hint?: string; placeholder?: string; numeric?: boolean; type?: "date" } = {},
  ) => (
    <Field label={label} htmlFor={`pf-field-${name}`} hint={opts.hint} error={issues[name]}>
      {(p) => (
        <input
          {...p}
          name={name}
          type={opts.type ?? "text"}
          inputMode={opts.numeric ? "numeric" : undefined}
          placeholder={opts.placeholder}
          defaultValue={defaults[name]}
          className={`${p.className} ${PHONE_TEXT}`}
        />
      )}
    </Field>
  );
  const area = (name: ScalarField, label: string, hint: string, rows: number) => (
    <Field label={label} htmlFor={`pf-field-${name}`} hint={hint}>
      {(p) => <textarea {...p} name={name} rows={rows} defaultValue={defaults[name]} className={`${TEXTAREA_CLASS} ${PHONE_TEXT} [&:lang(km)]:leading-[1.75]`} />}
    </Field>
  );
  const select = (name: "article_type" | "language", label: string, options: { value: string; label: string }[]) => {
    const stored = defaults[name];
    // A stored value outside the list stays what it is until someone changes it.
    const all = options.some((o) => o.value === stored) ? options : [{ value: stored, label: stored }, ...options];
    return <PlainSelect name={name} label={label} options={all} stored={stored} onPicked={markDirty} />;
  };

  return (
    <>
      <Section title={t("fieldTitle")} hint={t("titleHint")}>
        {onOpenDoi && !filledFrom && (
          <button type="button" className={`${LINK} min-h-11 cursor-pointer text-sm`} onClick={onOpenDoi}>
            {t("doiInstead")}
          </button>
        )}
        {filledFrom && (
          <p role="status" className="break-words text-sm leading-6 text-success-text [&:lang(km)]:leading-[1.75]">
            {t("filledFrom", { doi: filledFrom })}
          </p>
        )}
        <Field {...languageLabel("en", t("fieldTitle"))} required htmlFor="pf-field-title" error={issues.title}>
          {(p) => (
            <textarea
              {...p}
              name="title"
              rows={2}
              value={title}
              onChange={(e) => onTitle(e.target.value)}
              // A title is one line however long; Enter would put a break in it.
              onKeyDown={(e) => {
                if (e.key === "Enter") e.preventDefault();
              }}
              className={`${TEXTAREA_CLASS} ${PHONE_TEXT} ${issues.title ? "border-danger" : ""}`}
            />
          )}
        </Field>
        <div key={`title-${epoch}`} className="space-y-5">
          <Field {...languageLabel("km", t("fieldTitle"))} htmlFor="pf-field-title_km" error={issues.title_km}>
            {(p) => (
              <textarea
                {...p}
                name="title_km"
                lang="km"
                rows={2}
                defaultValue={defaults.title_km}
                onKeyDown={(e) => {
                  if (e.key === "Enter") e.preventDefault();
                }}
                className={`${TEXTAREA_CLASS} ${PHONE_TEXT} leading-[1.75]`}
              />
            )}
          </Field>
          <div className={PAIR}>
            {select("article_type", t("fieldType"), TYPES.map((v) => ({ value: v, label: tj(`articleType.${v}`) })))}
            {select("language", t("fieldLanguage"), [
              { value: "en", label: t("langEn") },
              { value: "km", label: t("langKm") },
            ])}
          </div>
          <div>
            <SlugField
              value={slug}
              onChange={onSlug}
              source={title}
              routePrefix={ARTICLES_BASE_PATH}
              siteUrl={SITE_URL}
              slugify={derivedSlug}
              // By this article's own id, so it never reports its own address as taken.
              checkAvailability={(candidate) => checkPublicationSlugAvailable(candidate, publicationId ?? undefined)}
              // The save refuses a second article at the same address.
              takenIsError
              required
              htmlFor="pf-field-slug"
              error={issues.slug}
              labels={{
                label: t("fieldSlug"),
                autoHint: t("slugAuto"),
                reset: t("slugReset"),
                checking: t("slugChecking"),
                available: t("slugAvailable"),
                taken: t("slugTaken"),
              }}
            />
            {publicationId && <p className={HINT_CLASS}>{t("slugHint")}</p>}
          </div>
        </div>
      </Section>

      <Section title={t("authors.heading")} hint={t("authors.hint")}>
        <AuthorshipEditor value={authors} onChange={onAuthors} />
      </Section>

      <Section title={t("journalHeading")} hint={t("journalHint")}>
        <div key={`journal-${epoch}`} className="space-y-5">
          <JournalName options={journalOptions} stored={defaults.journal_name} error={issues.journal_name} />
          <div className={PAIR}>
            {input("volume", t("fieldVolume"), { numeric: true })}
            {input("issue_no", t("fieldIssue"), { numeric: true })}
            {input("page_start", t("fieldPageStart"), { numeric: true })}
            {input("page_end", t("fieldPageEnd"), { numeric: true })}
            {input("publication_date", t("fieldDate"), { type: "date" })}
            {input("article_no", t("fieldArticleNo"), { hint: t("articleNoHint") })}
          </div>
        </div>
      </Section>

      <Section title={t("rightsHeading")} hint={t("rightsHint")}>
        <div key={`rights-${epoch}`} className="space-y-5">
          <Field label="DOI" htmlFor="pf-field-doi" error={issues.doi}>
            {(p) => (
              <span
                className={`focus-shell flex h-11 overflow-hidden rounded-lg border bg-bg-surface shadow-sm ${
                  issues.doi ? "border-danger" : "border-divider hover:border-border-strong"
                }`}
              >
                <span className="flex items-center border-r border-divider bg-paper px-3 text-sm text-text-muted" aria-hidden="true">
                  https://doi.org/
                </span>
                <input
                  id={p.id}
                  name="doi"
                  aria-invalid={p["aria-invalid"]}
                  aria-describedby={p["aria-describedby"]}
                  className={`min-w-0 flex-1 bg-transparent px-3 text-sm outline-none ${PHONE_TEXT}`}
                  defaultValue={defaults.doi}
                  spellCheck={false}
                  autoComplete="off"
                  onBlur={(e) => {
                    const doi = e.target.value.replace(DOI_PREFIX, "").trim();
                    if (doi === e.target.value) return;
                    e.target.value = doi;
                    markDirty();
                  }}
                />
              </span>
            )}
          </Field>
          <div className={PAIR}>
            {input("copyright", t("fieldCopyright"))}
            {input("license", t("fieldLicence"), { placeholder: "CC BY 4.0" })}
          </div>
        </div>
      </Section>

      <Section title={t("extrasHeading")} hint={t("extrasHint")}>
        <div key={`extras-${epoch}`} className="space-y-5">
          {input("keywords", t("fieldKeywords"), { hint: t("commaHint", { max: 20 }) })}
          {input("subjects", t("fieldSubjects"), { hint: t("commaHint", { max: 12 }) })}
          <Fold title={t("foldTitle")} hint={t("foldHint")}>
            <div className={PAIR}>
              {input("publisher", t("fieldPublisher"))}
              {input("isbn", "ISBN")}
            </div>
            {area("table_of_contents", t("fieldToc"), t("tocHint"), 6)}
            {area("learning_outcomes", t("fieldOutcomes"), t("onePerLine"), 4)}
            {area("faqs", t("fieldFaq"), t("faqHint"), 6)}
          </Fold>
        </div>
      </Section>

      {publicationId && <DeleteArticle id={publicationId} onDeleted={onDeleted} />}
    </>
  );
}

/** Keeps its own value, like the plain fields around it; the form reads its hidden input. */
function PlainSelect({
  name,
  label,
  options,
  stored,
  onPicked,
}: {
  name: string;
  label: string;
  options: { value: string; label: string }[];
  stored: string;
  onPicked: () => void;
}) {
  const tj = useTranslations("adminJournals");
  const [value, setValue] = useState(stored);
  return (
    <Field label={label} htmlFor={`pf-field-${name}`}>
      <SearchableSelect
        menuClassName="adm-menu"
        id={`pf-field-${name}`}
        name={name}
        options={options}
        value={value}
        onChange={(v) => {
          setValue(v);
          onPicked();
        }}
        ariaLabel={`${label}: ${options.find((o) => o.value === value)?.label ?? ""}`}
        chevron="down"
        searchPlaceholder={tj("searchOptions")}
        searchLabel={tj("searchIn", { field: label })}
        noResultsText={tj("noOptions")}
      />
    </Field>
  );
}

/** A name from the list links the article to that journal when it is saved; any other name is kept as text. */
function JournalName({ options, stored, error }: { options: string[]; stored: string; error?: string }) {
  const t = useTranslations("adminArticles.form");
  const [typed, setTyped] = useState(stored);
  const key = typed.trim().toLowerCase();
  const linked = options.some((o) => o.trim().toLowerCase() === key);
  const hint = !key ? undefined : linked ? (
    <span className="text-success-text">{t("journalLinked")}</span>
  ) : (
    <>
      {t("journalUnknown")}{" "}
      <a href={`/admin/journals/new?title=${encodeURIComponent(typed.trim())}`} target="_blank" rel="noopener noreferrer" className={LINK}>
        {t("journalCreate")}
      </a>
    </>
  );
  return (
    <Field label={t("fieldJournal")} htmlFor="pf-field-journal_name" hint={hint} error={error}>
      {(p) => (
        <>
          <input
            {...p}
            name="journal_name"
            defaultValue={stored}
            list="pf-journal-options"
            autoComplete="off"
            onChange={(e) => setTyped(e.target.value)}
            className={`${p.className} ${PHONE_TEXT}`}
          />
          <datalist id="pf-journal-options">
            {options.map((name) => (
              <option key={name} value={name} />
            ))}
          </datalist>
        </>
      )}
    </Field>
  );
}

function DeleteArticle({ id, onDeleted }: { id: string; onDeleted: () => void }) {
  const t = useTranslations("adminArticles.form");
  const ta = useTranslations("adminArticles");
  const tj = useTranslations("adminJournals");
  const router = useRouter();
  const toast = useToast();
  const allowed = useCan("publications.delete");
  const [asking, setAsking] = useState(false);
  const [busy, setBusy] = useState(false);
  if (!allowed) return null;

  async function remove() {
    setBusy(true);
    const res = await deletePublication(id).catch((e: unknown) => ({ success: false as const, error: e instanceof Error ? e.message : String(e) }));
    setBusy(false);
    setAsking(false);
    if (!res.success) {
      toast.error(t("deleteFailed", { reason: res.error ?? "" }));
      return;
    }
    onDeleted();
    toast.success(ta("deleteDone", { count: 1 }));
    router.push("/admin/publications");
    router.refresh();
  }

  return (
    <div className="flex flex-wrap items-center justify-between gap-3 px-5 py-4">
      <p className={MUTED}>{t("deleteHint")}</p>
      <button type="button" className={DANGER} onClick={() => setAsking(true)}>
        {t("deleteArticle")}
      </button>
      <ConfirmDialog
        open={asking}
        title={ta("deleteTitle", { count: 1 })}
        description={ta("deleteBody")}
        confirmLabel={ta("delete")}
        busyLabel={ta("deleting")}
        cancelLabel={tj("cancel")}
        busy={busy}
        onCancel={() => setAsking(false)}
        onConfirm={() => void remove()}
      />
    </div>
  );
}
