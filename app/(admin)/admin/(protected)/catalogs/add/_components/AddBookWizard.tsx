"use client";
// Steps two and three of a new record: its details, then its physical copies.

import { useRef, useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft } from "lucide-react";
import { addCatalogBook, checkCatalogSlugAvailable, type KohaDuplicate } from "../../actions";
import TagInput from "@/components/ui/core/TagInput";
import { ConfirmDialog } from "@/components/admin/kit";
import CatalogCoverField from "@/components/admin/catalogs/CatalogCoverField";
import BookDescriptionField from "@/components/admin/catalogs/BookDescriptionField";
import {
  Field,
  FormSection,
  FormShell,
  StickyActionBar,
  SlugField,
  ButtonBusy,
  UnsavedPill,
  focusFirstInvalidAfterPaint,
  useDirtyGuard,
  BTN_PRIMARY,
  BTN_QUIET,
  FIELD_FULL_CLASS,
  FIELD_GRID_CLASS,
} from "@/components/admin/kit/form";
import SeoOverrideFields from "@/components/admin/seo/SeoOverrideFields";
import { SITE_URL } from "@/lib/seo/site";
import { catalogRecordSlug } from "@/lib/catalog";
import type { CatalogPrefill } from "@/lib/isbn/prefill";
import LanguageField from "../../_components/record/LanguageField";
import SubjectSection from "../../_components/record/SubjectSection";
import AddAside, { type AddFacts } from "./AddAside";
import AddCopiesStep, { type SavedBook } from "./AddCopiesStep";
import AddSteps from "./AddSteps";
import KohaDuplicateNotice from "./KohaDuplicateNotice";

const FACTS = ["title", "author", "publisher", "year", "category", "ddc", "shelf_location", "description"] as const;

export default function AddBookWizard({
  categories,
  initial,
  backToIsbn,
  onAnother,
  notice,
  writesToKoha = false,
}: {
  categories: string[];
  /**
   * Starting values from Add by ISBN. The fields stay uncontrolled, so the
   * caller remounts this component (a new `key`) to apply a different set.
   */
  initial?: CatalogPrefill;
  backToIsbn: { label: string; go: () => void };
  /** Start over with an empty ISBN box, once this book is saved. */
  onAnother: () => void;
  /** Shown above the fields — where the starting values came from. */
  notice?: React.ReactNode;
  /** KOHA_INTEGRATION=write: the record is created in Koha first (Phase 5), and its copies are added there. */
  writesToKoha?: boolean;
}) {
  const t = useTranslations("adminCatalog.form");
  const te = useTranslations("adminCatalog.edit");
  const tk = useTranslations("adminCatalog.koha");
  const router = useRouter();
  const formRef = useRef<HTMLFormElement>(null);
  // Koha's duplicate check matched: shown until the librarian decides.
  const [kohaDup, setKohaDup] = useState<KohaDuplicate | null>(null);
  // "Create a new record anyway" — sent as x-confirm-not-duplicate, audited.
  const [overrideDup, setOverrideDup] = useState(false);
  // Koha created the record but this side failed: the next Save finishes it.
  const [kohaCreatedId, setKohaCreatedId] = useState<number | null>(null);
  // The last create's answer was lost: the next Save first looks for what it made.
  const [kohaRecheck, setKohaRecheck] = useState(false);
  const [saved, setSaved] = useState<{ book: SavedBook; koha: { biblioId: number; addItemUrl: string | null } | null } | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [fieldErrors, setFieldErrors] = useState<Record<string, string>>({});
  const [loading, setLoading] = useState(false);
  const [dirty, setDirty] = useState(false);
  // What a confirmed "leave without saving" goes on to do. Kept while the
  // dialog closes, so `leaving` alone says whether it is open.
  const [leaving, setLeaving] = useState<"isbn" | "catalog" | null>(null);
  // Mirrors of the (uncontrolled) form fields, for the preview and the checks.
  const [facts, setFacts] = useState<AddFacts>({
    title: initial?.title ?? "",
    author: initial?.author ?? "",
    publisher: initial?.publisher ?? "",
    year: initial?.year ?? "",
    description: initial?.description ?? "",
    category: "",
    ddc: "",
    shelf_location: "",
  });
  const [cover, setCover] = useState<string | null>(null);
  const [language, setLanguage] = useState<string>(initial?.language ?? "km");
  // The slug is controlled: it follows the title until the cataloguer edits it.
  const [slug, setSlug] = useState("");

  useDirtyGuard(dirty && !saved);

  function readFacts() {
    const form = formRef.current;
    if (!form) return;
    const next = { ...facts };
    for (const name of FACTS) next[name] = (form.elements.namedItem(name) as HTMLInputElement | HTMLTextAreaElement | null)?.value.trim() ?? "";
    setFacts(next);
  }

  function leave(to: "isbn" | "catalog") {
    if (to === "isbn") backToIsbn.go();
    else router.push("/admin/catalogs");
  }

  async function handleAddBook(formData: FormData) {
    if (loading) return;
    setError(null);
    setFieldErrors({});

    // The two fields a record cannot do without, answered here in the reader's
    // own language. The server checks them again.
    const missing: Record<string, string> = {};
    if (!String(formData.get("title") ?? "").trim()) missing.title = t("titleNeeded");
    if (!String(formData.get("author") ?? "").trim()) missing.author = t("authorNeeded");
    if (Object.keys(missing).length) {
      setFieldErrors(missing);
      setError(t("fixFields"));
      focusFirstInvalidAfterPaint(() => formRef.current);
      return;
    }

    setLoading(true);
    try {
      const result = await addCatalogBook(formData);
      setOverrideDup(false);
      if (result.success) {
        setSaved({
          book: {
            id: result.book.id,
            shelf_location: result.book.shelf_location,
            title: formData.get("title") as string,
            author: formData.get("author") as string,
            category: formData.get("category") as string,
            // A picked file's address dies with this form, so it gets a new one.
            cover: cover?.startsWith("blob:") ? URL.createObjectURL(formData.get("cover_file") as File) : cover,
          },
          koha: result.koha ?? null,
        });
      } else {
        setError(result.error || t("addFailed"));
        setFieldErrors(result.fieldErrors ?? {});
        setKohaDup(result.kohaDuplicate ?? null);
        if (result.kohaCreatedId) setKohaCreatedId(result.kohaCreatedId);
        // Keep rechecking until a save gets a definite answer.
        setKohaRecheck(Boolean(result.kohaAmbiguous) || (kohaRecheck && !result.kohaDuplicate));
        if (result.fieldErrors) focusFirstInvalidAfterPaint(() => formRef.current);
      }
    } catch (err) {
      setError(err instanceof Error ? err.message : t("unexpectedError"));
    } finally {
      setLoading(false);
    }
  }

  if (saved) return <AddCopiesStep book={saved.book} koha={saved.koha} onAnother={onAnother} />;

  // The hidden fields must be in the DOM before the form is read.
  const submitAgain = () => requestAnimationFrame(() => formRef.current?.requestSubmit());

  return (
    <FormShell
      backHref="/admin/catalogs"
      backLabel={t("backToCatalog")}
      title={t("addBookTitle")}
      twoTone
      description={writesToKoha ? tk("addSubtitleWrite") : undefined}
      action={handleAddBook}
      formRef={formRef}
      onFormChange={(e) => {
        // A box without a name is a tool of the form, not a value it saves.
        if (!(e.target as HTMLInputElement).name) return;
        setDirty(true);
        readFacts();
      }}
      headerActions={<AddSteps at="details" />}
      context={<AddAside facts={facts} cover={cover} hint={writesToKoha ? tk("addContextWrite") : t("addContextBody")} />}
      actions={
        <StickyActionBar
          status={
            error ? <span role="alert" className="ccf-bad">{error}</span>
            : dirty ? <UnsavedPill label={te("unsavedChanges")} />
            : t("addStatusHint")
          }
        >
          <button type="button" className={BTN_QUIET} disabled={loading} onClick={() => (dirty ? setLeaving("catalog") : leave("catalog"))}>
            {t("cancel")}
          </button>
          <button type="submit" disabled={loading} className={BTN_PRIMARY}>
            {loading ? <ButtonBusy label={t("saving")} /> : writesToKoha ? tk("saveToKoha") : t("saveAndAddCopies")}
          </button>
        </StickyActionBar>
      }
    >
      <ConfirmDialog
        open={leaving !== null}
        title={te("discardTitle")}
        description={t("leaveBody")}
        confirmLabel={te("discardConfirm")}
        onCancel={() => setLeaving(null)}
        onConfirm={() => {
          const to = leaving;
          setLeaving(null);
          if (to) leave(to);
        }}
      />

      <div className="ccf-top">
        <button type="button" className="adm-link" disabled={loading} onClick={() => (dirty ? setLeaving("isbn") : leave("isbn"))}>
          <ArrowLeft aria-hidden="true" />
          {backToIsbn.label}
        </button>
        {notice}
        {/* Phase 5 decisions travel with the next submit. */}
        {overrideDup && <input type="hidden" name="koha_confirm_not_duplicate" value="1" />}
        {kohaCreatedId !== null && <input type="hidden" name="koha_adopt_biblio_id" value={kohaCreatedId} />}
        {kohaRecheck && <input type="hidden" name="koha_recheck" value="1" />}
        {kohaDup && (
          <KohaDuplicateNotice
            dup={kohaDup}
            busy={loading}
            onUseKoha={(id) => {
              // Link this record to the Koha one: nothing new is created in Koha.
              setKohaCreatedId(id);
              setKohaRecheck(false);
              submitAgain();
            }}
            onCreateAnyway={() => {
              setOverrideDup(true);
              submitAgain();
            }}
          />
        )}
      </div>

      <FormSection title={t("section.details")}>
        <div className={FIELD_GRID_CLASS}>
          <Field label={t("titleReq")} required htmlFor="f-title" error={fieldErrors.title} className={FIELD_FULL_CLASS}>
            {(p) => <input {...p} name="title" defaultValue={initial?.title} placeholder={t("titlePlaceholder")} />}
          </Field>
          <SlugField
            value={slug}
            onChange={setSlug}
            source={facts.title}
            routePrefix="/catalogs"
            className={FIELD_FULL_CLASS}
            siteUrl={SITE_URL}
            checkAvailability={checkCatalogSlugAvailable}
            slugify={catalogRecordSlug}
            disabled={loading}
            error={fieldErrors.slug}
            labels={{
              label: t("slug"),
              autoHint: t("slugAuto"),
              reset: t("slugReset"),
              checking: t("slugChecking"),
              available: t("slugAvailable"),
              taken: t("slugTaken"),
            }}
          />
          <Field label={t("authorReq")} required htmlFor="f-author" error={fieldErrors.author}>
            {(p) => <input {...p} name="author" defaultValue={initial?.author} placeholder={t("authorPlaceholder")} />}
          </Field>
          <LanguageField
            value={language}
            onChange={(v) => {
              setLanguage(v);
              setDirty(true);
            }}
            disabled={loading}
            error={fieldErrors.language}
          />
          <Field label={t("isbn")} htmlFor="f-isbn" error={fieldErrors.isbn}>
            {(p) => <input {...p} name="isbn" defaultValue={initial?.isbn} placeholder="978-0-000-00000-0" />}
          </Field>
          <Field label={t("year")} htmlFor="f-year" error={fieldErrors.year}>
            {(p) => <input {...p} name="year" defaultValue={initial?.year} inputMode="numeric" placeholder={t("yearPlaceholder2")} />}
          </Field>
          <Field label={t("publisher")} htmlFor="f-publisher" error={fieldErrors.publisher} className={FIELD_FULL_CLASS}>
            {(p) => <input {...p} name="publisher" defaultValue={initial?.publisher} />}
          </Field>
        </div>
      </FormSection>

      <SubjectSection errors={fieldErrors} categories={categories} />

      <FormSection title={t("section.description")}>
        <BookDescriptionField
          defaultValue={initial?.description}
          error={fieldErrors.description}
          disabled={loading}
          onChanged={() => {
            setDirty(true);
            readFacts();
          }}
        />
        <Field label={t("keywords")} htmlFor="f-keywords" hint={t("keywordsHint")} error={fieldErrors.keywords}>
          <TagInput id="f-keywords" name="keywords" defaultTags={initial?.keywords} placeholder={t("keywordsPlaceholder")} disabled={loading} />
        </Field>
      </FormSection>

      <CatalogCoverField
        initialCoverUrl={null}
        initialSource="generated"
        importFrom={initial?.coverImportUrl ?? null}
        title={facts.title}
        author={facts.author}
        category={facts.category}
        disabled={loading}
        onChanged={() => setDirty(true)}
        onPreview={setCover}
        error={fieldErrors.cover}
      />

      <SeoOverrideFields routePrefix="/catalogs" slug={slug} siteUrl={SITE_URL} fallbackTitle={facts.title} fallbackDescription={facts.description} disabled={loading} />
    </FormShell>
  );
}
