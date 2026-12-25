"use client";
// app/admin/catalogs/edit/[id]/EditBookWizard.tsx
// Tabbed editor for one catalog record:
//   Tab 1 — Book Information (bibliographic fields only)
//   Tab 2 — Physical Copies (CopiesPanel — inventory lives on copy rows)
//
// Inventory fields (total copies, per-copy accession numbers) are deliberately
// NOT on the book form: totals are derived from copy rows and cannot be typed.

import "@/app/admin-catalogform.css";
import { useMemo, useRef, useState } from "react";
import { usePathname, useRouter, useSearchParams } from "next/navigation";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { updateCatalogBook, checkCatalogSlugAvailable } from "../../../actions";
import type { CatalogBook } from "@/lib/catalog";
import type { CatalogCopy } from "../../../copy-actions";
import { computeCopyStats, catalogRecordSlug } from "@/lib/catalog";
import type { CurrentRecord, EnrichField, FillValue } from "@/lib/isbn/enrich";
import type { IsbnProvider } from "@/lib/isbn/types";
import type { CoverSource } from "@/lib/catalog-cover-shared";
import { isDerivedDescription } from "@/lib/catalogs/derived-description";
import { assessCatalogRecordHealth } from "@/lib/catalogs/record-health";
import { SITE_URL } from "@/lib/seo/site";
import { ConfirmDialog } from "@/components/admin/kit";
import TagInput from "@/components/ui/core/TagInput";
import {
  ContextPanel,
  Field,
  FormSection,
  FormShell,
  FormTabs,
  SlugField,
  focusFirstInvalidAfterPaint,
  useDirtyGuard,
  BTN_SECONDARY,
  FIELD_FULL_CLASS,
  FIELD_GRID_CLASS,
  type FormTab,
} from "@/components/admin/kit/form";
import CatalogCoverField from "@/components/admin/catalogs/CatalogCoverField";
import BookDescriptionField from "@/components/admin/catalogs/BookDescriptionField";
import SeoOverrideFields from "@/components/admin/seo/SeoOverrideFields";
import CopiesPanel from "../../../_components/CopiesPanel";
import BookPreview from "../../../_components/record/BookPreview";
import LanguageField from "../../../_components/record/LanguageField";
import SubjectSection from "../../../_components/record/SubjectSection";
import { recordFieldSources } from "../../../review/actions";
import EditActionBar from "./EditActionBar";
import FetchByIsbn from "./FetchByIsbn";
import RecordHealthPanel from "./RecordHealthPanel";
import TitleSearch from "./TitleSearch";
import { REVIEW_INTENT_FIELD, type EditorReview, type ReviewIntent } from "./editor-review";
import { useFieldProvenance } from "./use-field-provenance";

export type { EditorReview };

type Tab = "info" | "media" | "copies";

/** Fields on the "Cover & SEO" tab, for finding the tab an error is on. */
const MEDIA_FIELDS = new Set(["cover", "keywords", "seo_title", "seo_description", "og_image"]);

/*
  Three tabs where there were two. The Info tab had grown into the whole record —
  bibliographic fields, the cover picker, the description, keywords and four SEO
  overrides in one scrolling column — so the fields an editor actually came for
  (title, author, call number) shared a screen with a cover uploader and a
  search-engine preview. Cover and SEO are the same job, done once, and they now
  have their own tab.

  A record linked to Koha (0157) is partly owned by Koha: the sync overwrites
  its bibliographic fields and its copies (docs/KOHA-SYNC.md). The form stays
  editable — the e-Library's own fields live on the same screen — so a note says
  which is which rather than disabling half the inputs.
*/
const TABS = [
  { key: "info", labelKey: "tabInfo" },
  { key: "media", labelKey: "tabMedia" },
  { key: "copies", labelKey: "tabCopies" },
] as const;

export default function EditBookWizard({
  book,
  coverSource,
  categories,
  initialCopies,
  initialTab = "info",
  koha,
  review,
}: {
  book: CatalogBook;
  coverSource: CoverSource;
  categories: string[];
  initialCopies: CatalogCopy[];
  initialTab?: Tab;
  /**
   * The Koha integration's view of this record (docs/KOHA-WRITES.md): `owned`
   * when it is linked and the integration is on, `writes` when saving goes to
   * Koha first (Phase 5), and links into Koha's staff interface when
   * KOHA_STAFF_URL is set.
   */
  koha?: {
    owned: boolean; writes: boolean; itemWrites?: boolean; recordUrl: string | null; addItemUrl: string | null;
    locations?: { code: string; label: string }[] | null;
  };
  review?: EditorReview;
}) {
  const router = useRouter();
  const pathname = usePathname();
  const searchParams = useSearchParams();
  const tr = useTranslations("adminCatalog.review");
  const t = useTranslations("adminCatalog.form");
  const te = useTranslations("adminCatalog.edit");
  const tk = useTranslations("adminCatalog.koha");
  const tf = useTranslations("adminCatalog.isbnFetch");
  const kohaId = book.koha_biblio_id ?? null;
  // Koha owns its copies and the fields derived from them (call number, department).
  const kohaOwned = kohaId !== null && !!koha?.owned;
  const [tab, setTab] = useState<Tab>(initialTab);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [saved, setSaved] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  // The form is uncontrolled, but the slug field needs a live title to offer
  // "use the title", and the slug itself has to be controlled to be previewed.
  const [title, setTitle] = useState(book.title);
  const [slug, setSlug] = useState(book.slug);
  const [language, setLanguage] = useState<string>(book.language ?? "");
  // Cancel, Previous and Skip leave the record, so with unsaved edits they ask first.
  const [pendingNav, setPendingNav] = useState<string | null>(null);
  const formRef = useRef<HTMLFormElement>(null);
  // Fetch by ISBN reads the ISBN live, and fills fields the form does not
  // control: keywords and the cover remount with new starting values.
  const [isbn, setIsbn] = useState(book.isbn ?? "");
  const keywordsRef = useRef<string[]>(book.keywords ?? []);
  const [keywordsSeed, setKeywordsSeed] = useState({ key: 0, tags: book.keywords ?? [] });
  const [coverImport, setCoverImport] = useState<string | null>(null);
  const [cover, setCover] = useState<string | null>(book.cover_url);

  useDirtyGuard(dirty);

  function touch() {
    setDirty(true);
    setSaved(null);
  }

  const { provenanceHints, creditFetched, creditDescription, settle } = useFieldProvenance(book, formRef, keywordsRef);

  function readCurrent(): CurrentRecord {
    const el = (name: string) => formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
    const description = el("description")?.value ?? "";
    const publisher = el("publisher")?.value ?? "";
    return {
      description,
      descriptionIsDerived: isDerivedDescription({
        description,
        title,
        author: el("author")?.value,
        category: el("category")?.value,
        department: el("department")?.value,
        ddc: el("ddc")?.value,
        publisher,
        shelfLocation: el("shelf_location")?.value,
      }),
      publisher,
      year: el("year")?.value ?? "",
      language,
      keywords: keywordsRef.current,
      // A cover already offered (or any cover of the record's own) is not replaced.
      coverIsGenerated: coverSource === "generated" && coverImport === null,
    };
  }

  function applyFetched(
    values: Partial<Record<EnrichField, FillValue>>,
    sources: Partial<Record<EnrichField, IsbnProvider>> = {},
    isbn13: string | null = null,
  ) {
    creditFetched(values, sources, isbn13);
    for (const name of ["description", "publisher", "year"] as const) {
      const v = values[name];
      const el = formRef.current?.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null;
      if (typeof v === "string" && el) el.value = v;
    }
    if (typeof values.language === "string") setLanguage(values.language);
    if (Array.isArray(values.keywords)) setKeywordsSeed((s) => ({ key: s.key + 1, tags: values.keywords as string[] }));
    if (typeof values.cover === "string") setCoverImport(values.cover);
    touch();
  }

  const stats = useMemo(() => computeCopyStats(initialCopies), [initialCopies]);
  const health = useMemo(() => assessCatalogRecordHealth(book, stats), [book, stats]);

  const updateWithId = updateCatalogBook.bind(null, book.id);

  // Every tab stays mounted, so nothing typed is lost by looking at another one:
  // no question here, and the save bar follows for as long as there are edits.
  function switchTab(next: Tab) {
    if (next === tab) return;
    setTab(next);
    const qs = new URLSearchParams(searchParams.toString());
    if (next === "copies") qs.set("tab", "copies");
    else qs.delete("tab");
    // The current path, not the edit route: in the review workspace the URL
    // also carries the queue (language, filters), which a tab switch keeps.
    router.replace(`${pathname}${qs.size ? `?${qs}` : ""}`, { scroll: false });
  }

  function navigateTo(href: string) {
    if (dirty) {
      setPendingNav(href);
      return;
    }
    router.push(href);
  }

  /** Marks the fields and goes to the first one, on the other tab if that is where it is. */
  function showFieldErrors(errors: Record<string, string>) {
    setFieldErrors(errors);
    const names = Object.keys(errors);
    if (!names.length) return;
    const onMedia = (name: string) => MEDIA_FIELDS.has(name);
    if (!names.some((name) => onMedia(name) === (tab === "media")) || tab === "copies") switchTab(names.every(onMedia) ? "media" : "info");
    focusFirstInvalidAfterPaint(() => formRef.current);
  }

  async function handleUpdateBook(formData: FormData) {
    if (loading) return;
    const rawIntent = formData.get(REVIEW_INTENT_FIELD);
    formData.delete(REVIEW_INTENT_FIELD);
    const intent: ReviewIntent = review && (rawIntent === "next" || rawIntent === "verify") ? rawIntent : "save";
    setError(null);
    setFieldErrors({});
    setSaved(null);
    setLoading(true);
    try {
      // Nothing to save: go straight to the review step. A Koha write of an
      // unchanged record would only spend a round-trip to learn that.
      if (review && intent !== "save" && !dirty) {
        const refused = await review.after(intent);
        if (refused) setError(refused);
        return;
      }
      // Answered here in the reader's own language; the server checks them again.
      const missing: Record<string, string> = {};
      if (!String(formData.get("title") ?? "").trim()) missing.title = t("titleNeeded");
      if (!kohaOwned && !String(formData.get("author") ?? "").trim()) missing.author = t("authorNeeded");
      if (Object.keys(missing).length) {
        setError(t("fixFields"));
        showFieldErrors(missing);
        return;
      }
      const hints = provenanceHints(formData);
      const result = await updateWithId(formData);
      if (result.success) {
        setDirty(false);
        setSaved(te("savedMessage"));
        // Where the saved values came from — after the save, never before it.
        // A refusal here costs only the credit; the record is saved either way.
        let reviewVersion: number | undefined;
        if (hints.length) {
          const recorded = await recordFieldSources(book.id, hints).catch(() => null);
          if (recorded?.ok) reviewVersion = recorded.version;
          if (reviewVersion !== undefined) review?.onVersion?.(reviewVersion);
        }
        settle();
        if (review && intent !== "save") {
          // The record is saved whatever happens next; only the step after it may be refused.
          const refused = await review.after(intent, reviewVersion);
          if (refused) setError(tr("savedButStepRefused", { reason: refused }));
        }
      } else {
        setError(result.error || te("updateFailed"));
        showFieldErrors(result.fieldErrors ?? {});
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("unexpectedError"));
    } finally {
      setLoading(false);
    }
  }

  const onlyCopies = tab === "copies";

  return (
    <FormShell
      backHref={review?.backHref ?? "/admin/catalogs"}
      backLabel={review?.backLabel ?? t("backToCatalog")}
      title={book.title}
      description={review?.subtitle ?? te("title")}
      contentKey={tab}
      formRef={formRef}
      action={handleUpdateBook}
      onFormChange={(e) => {
        // Boxes without a name (the ISBN and title lookups, a list's search) and
        // the copies, which save by themselves, are not edits of this record.
        const el = e.target as HTMLInputElement;
        if (el.name && !el.closest("#catalog-panel-copies")) touch();
      }}
      headerActions={
        <>
          <span className="ccf-listed">{book.is_active ? te("listedPublicly") : te("unlisted")}</span>
          {book.is_active && (
            <a href={`/catalogs/${book.slug}`} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {te("viewPublic")}
            </a>
          )}
          {kohaOwned && koha?.recordUrl && (
            <a href={koha.recordUrl} target="_blank" rel="noopener noreferrer" className={BTN_SECONDARY}>
              <ExternalLink className="h-4 w-4" aria-hidden="true" />
              {tk("openInKoha")}
            </a>
          )}
        </>
      }
      tabs={
        <FormTabs
          idPrefix="catalog"
          ariaLabel={te("tabsAria")}
          active={tab}
          onChange={switchTab}
          tabs={TABS.map<FormTab<Tab>>(({ key, labelKey }) => {
            const bad = Object.keys(fieldErrors).some((name) => key !== "copies" && MEDIA_FIELDS.has(name) === (key === "media"));
            const unsaved = key === "info" && dirty;
            return {
              key,
              label: key === "copies" ? te("tabCopies", { count: stats.total }) : te(labelKey),
              state: bad ? "error" : unsaved ? "warning" : undefined,
              stateLabel: bad ? t("fixFields") : unsaved ? te("unsavedChanges") : undefined,
            };
          })}
        />
      }
      context={
        onlyCopies ? undefined : (
          <>
            {review?.panel}
            <ContextPanel title={te("contextRecordTitle")}>
              <BookPreview cover={cover} title={title || book.title} author={book.author} category={book.category} />
              <dl className="ccf-facts">
                <div><dt>{te("contextCategory")}</dt><dd>{book.category || "—"}</dd></div>
                <div><dt>{te("contextDdc")}</dt><dd>{book.ddc || "—"}</dd></div>
                <div><dt>{te("contextShelf")}</dt><dd>{book.shelf_location || "—"}</dd></div>
                <div><dt>{te("contextCopies")}</dt><dd>{stats.available} / {stats.total}</dd></div>
              </dl>
            </ContextPanel>
            <RecordHealthPanel checks={health} />
          </>
        )
      }
      actions={
        // Copies save by themselves: a bar there would offer to save a tab it has
        // no part in — unless edits made on the other tabs are still waiting.
        review || !onlyCopies || dirty || error ? (
          <EditActionBar review={review} loading={loading} dirty={dirty} error={error} saved={saved} onLeave={navigateTo} />
        ) : undefined
      }
    >
      <ConfirmDialog
        open={pendingNav !== null}
        title={te("discardTitle")}
        description={te("discardBody")}
        confirmLabel={te("discardConfirm")}
        onCancel={() => setPendingNav(null)}
        onConfirm={() => {
          const href = pendingNav;
          setPendingNav(null);
          if (href) router.push(href);
        }}
      />

      <div id="catalog-panel-info" role="tabpanel" aria-labelledby="catalog-tab-info" tabIndex={-1} hidden={tab !== "info"} className="focus:outline-none">
        {kohaId !== null && (
          <div className="af-note mb-7">
            <p className="af-note-title">{tk("linkedTitle", { id: kohaId })}</p>
            <p>{koha?.writes && kohaOwned ? tk("linkedBodyWrite") : tk("linkedBody")}</p>
          </div>
        )}

        <FormSection title={t("section.details")}>
          <div className={FIELD_GRID_CLASS}>
            <Field label={t("titleReq")} required htmlFor="f-title" error={fieldErrors.title} className={FIELD_FULL_CLASS}>
              {(p) => <input {...p} name="title" defaultValue={book.title} onChange={(e) => setTitle(e.target.value)} />}
            </Field>

            <div className={FIELD_FULL_CLASS}>
              <SlugField
                value={slug}
                // "Use the title" changes the value without a form event, so the
                // form-level handler never sees it: mark it here too.
                onChange={(next) => {
                  setSlug(next);
                  touch();
                }}
                source={title}
                routePrefix="/catalogs"
                siteUrl={SITE_URL}
                slugify={catalogRecordSlug}
                checkAvailability={(candidate) => checkCatalogSlugAvailable(candidate, book.id)}
                disabled={loading}
                required
                error={fieldErrors.slug}
                labels={{
                  label: t("slug"),
                  autoHint: t("slugAuto"),
                  reset: t("slugReset"),
                  checking: t("slugChecking"),
                  available: t("slugAvailable"),
                  taken: t("slugTakenEdit"),
                }}
              />
              {/* The old address is on shelf labels and in reading lists. It will
                  redirect, but the cataloguer should know that it changes. */}
              {slug !== book.slug && <p role="status" className="af-note af-note--wait mt-3">{t("slugChangeWarning", { oldSlug: book.slug })}</p>}
            </div>

            {/* Koha records may have no author (an anthology); Koha decides. */}
            <Field label={t("authorReq")} required={!kohaOwned} htmlFor="f-author" error={fieldErrors.author}>
              {(p) => <input {...p} name="author" defaultValue={book.author ?? ""} />}
            </Field>
            <LanguageField
              value={language}
              onChange={(v) => {
                setLanguage(v);
                touch();
              }}
              disabled={loading}
              error={fieldErrors.language}
            />

            <div className={`${FIELD_FULL_CLASS} af-fields`}>
              <FetchByIsbn
                bookId={book.id}
                isbn={isbn}
                recordTitle={title}
                readCurrent={readCurrent}
                onApply={applyFetched}
                disabled={loading}
                field={
                  <Field label={t("isbn")} htmlFor="f-isbn" error={fieldErrors.isbn} hint={tf("hint")}>
                    {(p) => (
                      <input {...p} name="isbn" defaultValue={book.isbn ?? ""} onChange={(e) => setIsbn(e.target.value)} placeholder="978-2-940396-75-7" />
                    )}
                  </Field>
                }
              />
              {/* No ISBN at hand: a title search that only SUGGESTS one — the details
                  still come through Fetch by ISBN above. Open on arrival in the
                  Khmer review queue, where ISBNs are rarest. */}
              <TitleSearch
                readTitle={() => title}
                readAuthor={() => (formRef.current?.elements.namedItem("author") as HTMLInputElement | null)?.value ?? ""}
                onUseIsbn={(isbn13) => {
                  const el = formRef.current?.elements.namedItem("isbn") as HTMLInputElement | null;
                  if (el) el.value = isbn13;
                  setIsbn(isbn13);
                  touch();
                }}
                disabled={loading}
                defaultOpen={review?.queue === "km" && !isbn}
                initialTitle={book.title}
                initialAuthor={book.author ?? ""}
              />
            </div>

            <Field label={t("publisher")} htmlFor="f-publisher" error={fieldErrors.publisher}>
              {(p) => <input {...p} name="publisher" defaultValue={book.publisher ?? ""} />}
            </Field>
            <Field label={t("year")} htmlFor="f-year" error={fieldErrors.year}>
              {(p) => <input {...p} name="year" inputMode="numeric" defaultValue={book.year ?? ""} placeholder={t("yearPlaceholder2")} />}
            </Field>
          </div>
        </FormSection>

        <SubjectSection values={book} errors={fieldErrors} categories={categories} kohaOwned={kohaOwned}>
          {/* Read only: totals are counted from the copies, never typed. */}
          <div className="ccf-totals">
            <p>
              <b>{stats.total}</b> {te("copies", { count: stats.total })} · <span className="ccf-ok">{te("available", { count: stats.available })}</span>
              <small>{te("totalsHint")}</small>
            </p>
            <button type="button" onClick={() => switchTab("copies")} className="adm-link">{te("managePhysical")}</button>
          </div>
        </SubjectSection>

        {/* On the first tab, beside the facts it describes: on "Cover & SEO" it
            went unseen, and Fetch by ISBN filled it out of sight. */}
        <FormSection title={t("section.description")}>
          <BookDescriptionField
            defaultValue={book.description}
            error={fieldErrors.description}
            disabled={loading}
            onChanged={touch}
            onFetchedApplied={creditDescription}
          />
        </FormSection>
      </div>

      <div id="catalog-panel-media" role="tabpanel" aria-labelledby="catalog-tab-media" tabIndex={-1} hidden={tab !== "media"} className="focus:outline-none">
        <CatalogCoverField
          // Remounts once when Fetch by ISBN finds a cover, preselecting it.
          key={coverImport ?? "cover"}
          importFrom={coverImport}
          initialCoverUrl={book.cover_url}
          initialSource={coverSource}
          title={title}
          author={book.author}
          category={book.category}
          disabled={loading}
          onChanged={touch}
          onPreview={setCover}
          error={fieldErrors.cover}
        />

        <FormSection title={t("section.keywords")}>
          <Field label={t("keywords")} htmlFor="f-keywords" hint={t("keywordsHint")} error={fieldErrors.keywords}>
            <TagInput
              id="f-keywords"
              key={keywordsSeed.key}
              name="keywords"
              defaultTags={keywordsSeed.tags}
              onChange={(tags) => {
                // Also called once on arrival, with nothing changed yet.
                if (tags.join() !== keywordsRef.current.join()) touch();
                keywordsRef.current = tags;
              }}
              placeholder={t("keywordsPlaceholder")}
              disabled={loading}
            />
          </Field>
        </FormSection>

        <SeoOverrideFields
          routePrefix="/catalogs"
          slug={book.slug}
          siteUrl={SITE_URL}
          defaultSeoTitle={book.seo_title}
          defaultSeoDescription={book.seo_description}
          defaultOgImage={book.og_image}
          fallbackTitle={book.author ? te("seoFallback", { title: book.title, author: book.author }) : book.title}
          fallbackDescription={book.description ?? ""}
          fallbackImage={book.cover_url}
          disabled={loading}
        />
      </div>

      <div id="catalog-panel-copies" role="tabpanel" aria-labelledby="catalog-tab-copies" tabIndex={-1} hidden={tab !== "copies"} className="focus:outline-none">
        {/* With copy writes on (Phase 6) the panel explains its own rules. */}
        {kohaId !== null && !(kohaOwned && koha?.itemWrites) && <p className="af-note mb-6">{tk("copiesBody")}</p>}
        {/* Mounted only while open. CopiesPanel fetches and holds its own copy
            rows, so keeping it alive behind the other two tabs made every
            catalog edit pay for inventory state nobody had asked to see. */}
        {tab === "copies" && (
          <CopiesPanel
            bookId={book.id}
            bookShelfLocation={book.shelf_location}
            initialCopies={initialCopies}
            kohaOwned={kohaOwned && kohaId !== null
              ? { biblioId: kohaId, addItemUrl: koha?.addItemUrl ?? null, writes: !!koha?.itemWrites, locations: koha?.locations ?? null }
              : undefined}
          />
        )}
      </div>
    </FormShell>
  );
}
