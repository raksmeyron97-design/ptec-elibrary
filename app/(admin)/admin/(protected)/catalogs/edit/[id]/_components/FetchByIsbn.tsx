"use client";
// "Fetch by ISBN" on the edit form (docs/CATALOG-REVIEW.md, Slice 5): ask this
// catalogue, Koha, Open Library and Google Books about the ISBN in the field,
// show what each REALLY answered as it answers, and offer a PREVIEW — nothing
// reaches the form until the librarian presses Apply, and nothing is saved
// until the ordinary Save (for a record Koha owns, the ordinary Koha write).
//
// The rules live in lib/isbn/enrich.ts and are unchanged: empty fields are
// fillable, different values are only offered, and nothing is filled while the
// found title disagrees with this record's. lib/isbn/fetch-review.ts arranges
// the answer: safe to apply / needs review / no trusted data, and editions as
// choices rather than a merge.
//
// Two requests, so each step's status is real: the catalogue and Koha first,
// then the providers (which run in parallel on the server, so they finish
// together — and the list says so rather than pretending otherwise).

import { useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ButtonBusy, BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY } from "@/components/admin/kit/form";
import { useToast } from "@/components/admin/kit";
import { checkIsbnIdentity, lookupIsbnProviders, type IsbnIdentityResponse } from "../../../isbn-actions";
import { parseIsbnInput } from "@/lib/isbn/identity";
import CandidateCover from "../../../_components/record/CandidateCover";
import type { CurrentRecord, EnrichField, FillValue } from "@/lib/isbn/enrich";
import {
  chosenValues,
  classifyLookup,
  fetchPreview,
  sameWorkCandidates,
  type EditionGroup,
  type FetchPreview,
} from "@/lib/isbn/fetch-review";
import type { IsbnCandidate, IsbnProvider } from "@/lib/isbn/types";

type StepState = "waiting" | "running" | "done" | "warn" | "error" | "skipped";
type StepId = "catalog" | "koha" | "open_library" | "google_books";
type Steps = Record<StepId, { state: StepState; text: string }>;
type Ok = Extract<IsbnIdentityResponse, { status: "ok" }>;

type View =
  | { kind: "idle" }
  | { kind: "mismatch"; candidates: IsbnCandidate[]; foundTitle: string; provider: IsbnProvider }
  | { kind: "editions"; groups: EditionGroup[] }
  | { kind: "preview"; preview: FetchPreview; chosen: Set<EnrichField>; partial: boolean }
  | { kind: "ended" };

const STEP_ORDER: StepId[] = ["catalog", "koha", "open_library", "google_books"];

export default function FetchByIsbn({
  bookId,
  isbn,
  recordTitle,
  readCurrent,
  onApply,
  disabled,
  field,
}: {
  bookId: string;
  /** The ISBN field's live value. */
  isbn: string;
  /** The title field's live value — what found records are checked against. */
  recordTitle: string;
  /** This record's values as they stand in the form right now. */
  readCurrent: () => CurrentRecord;
  /**
   * Values to put in the form, with the provider each came from and the ISBN
   * asked — so the editor can say where they came from once they are SAVED
   * (lib/catalogs/provenance.ts). The server re-checks every credit.
   */
  onApply: (
    values: Partial<Record<EnrichField, FillValue>>,
    sources: Partial<Record<EnrichField, IsbnProvider>>,
    isbn13: string | null,
  ) => void;
  disabled?: boolean;
  /** The ISBN <Field>, laid out beside the button. */
  field: React.ReactNode;
}) {
  const t = useTranslations("adminCatalog.isbnFetch");
  const ti = useTranslations("adminCatalog.isbn");
  const tf = useTranslations("adminCatalog.form");
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const inFlight = useRef(false);
  const [steps, setSteps] = useState<Steps | null>(null);
  const [duplicates, setDuplicates] = useState<Ok["local"]>([]);
  const [view, setView] = useState<View>({ kind: "idle" });
  const [askedIsbn, setAskedIsbn] = useState<string | null>(null);

  const parsed = parseIsbnInput(isbn);
  const fieldLabel = (f: EnrichField) => t(`field.${f}`);
  const providerName = (p: IsbnProvider | null) => (p ? ti(`provider.${p}`) : "—");
  const show = (f: EnrichField, v: FillValue | null) =>
    v == null ? "—" : Array.isArray(v) ? v.join(", ") : f === "language" ? tf(`lang.${v}`) : f === "cover" ? t("coverFound") : v;

  const setStep = (id: StepId, state: StepState, text: string) =>
    setSteps((s) => (s ? { ...s, [id]: { state, text } } : s));

  function openPreview(candidates: IsbnCandidate[], partial: boolean) {
    const preview = fetchPreview(readCurrent(), candidates);
    if (!preview || (preview.safe.length === 0 && preview.review.length === 0)) {
      toast.info(t("nothingToFill", { sources: [...new Set(candidates.map((c) => providerName(c.provider)))].join(", ") }));
      setView({ kind: "ended" });
      return;
    }
    const chosen = new Set<EnrichField>([...preview.safe, ...preview.review].filter((i) => i.preselected).map((i) => i.field));
    setView({ kind: "preview", preview, chosen, partial });
  }

  async function run() {
    if (inFlight.current || !parsed.ok) return;
    inFlight.current = true;
    setBusy(true);
    setView({ kind: "idle" });
    setDuplicates([]);
    setAskedIsbn(parsed.isbn13);
    const waiting = { state: "waiting" as const, text: t("step.waiting") };
    setSteps({ catalog: { state: "running", text: t("step.checking") }, koha: { state: "running", text: t("step.checking") }, open_library: waiting, google_books: waiting });
    try {
      // Step 1 — this catalogue and Koha. This record may already carry the ISBN; that is not a reason to stop.
      const id = await checkIsbnIdentity(isbn);
      if (id.status !== "ok") {
        const text = id.status === "invalid" ? ti(`err.${id.reason}`) : id.status === "rate_limited" ? ti("err.rate_limited") : ti("err.failed", { message: id.message });
        setSteps({ catalog: { state: "error", text }, koha: { state: "skipped", text: t("step.notAsked") }, open_library: { state: "skipped", text: t("step.notAsked") }, google_books: { state: "skipped", text: t("step.notAsked") } });
        setView({ kind: "ended" });
        return;
      }
      const others = id.local.filter((r) => r.id !== bookId);
      setDuplicates(others);
      setStep("catalog", others.length ? "warn" : "done", others.length ? t("step.catalogOthers", { count: others.length }) : t("step.catalogNone"));
      if (id.koha.status === "not_connected") setStep("koha", "skipped", t("step.kohaNotConnected"));
      else if (id.koha.status === "error") setStep("koha", "warn", t("step.kohaError"));
      else setStep("koha", "done", id.koha.matches.length ? t("step.kohaFound", { ids: id.koha.matches.map((m) => `#${m.biblioId}`).join(", ") }) : t("step.kohaNone"));

      // Step 2 — the cache, then the providers (in parallel on the server).
      setStep("open_library", "running", t("step.asking"));
      setStep("google_books", "running", t("step.asking"));
      const res = await lookupIsbnProviders(id.isbn13);
      if (res.status !== "ok") {
        const text = res.status === "rate_limited" ? ti("err.rate_limited") : ti("err.not_an_isbn");
        setStep("open_library", "error", text);
        setStep("google_books", "error", text);
        setView({ kind: "ended" });
        return;
      }
      for (const o of res.outcomes) {
        if (o.status === "found") setStep(o.provider, "done", ti("outcome.found", { count: o.count, cached: String(o.cached) }));
        else if (o.status === "not_found") setStep(o.provider, "done", ti("outcome.not_found", { cached: String(o.cached) }));
        else if (o.status === "skipped") setStep(o.provider, "skipped", ti("outcome.skipped"));
        else setStep(o.provider, "error", ti(`outcomeError.${o.kind}`));
      }

      const result = classifyLookup(recordTitle, res.candidates, res.outcomes);
      if (result.kind === "not_found") {
        toast.warning(t("fetchNotFound"));
        setView({ kind: "ended" });
      } else if (result.kind === "incomplete") {
        toast.warning(t("fetchIncomplete"));
        setView({ kind: "ended" });
      } else if (result.kind === "mismatch") {
        setView({ kind: "mismatch", candidates: res.candidates, foundTitle: result.foundTitle, provider: result.provider });
      } else if (result.kind === "ambiguous") {
        setView({ kind: "editions", groups: result.groups });
      } else {
        openPreview(sameWorkCandidates(recordTitle, res.candidates), result.partial);
      }
    } catch (e) {
      toast.error(ti("err.failed", { message: e instanceof Error ? e.message : "" }));
      setView({ kind: "ended" });
    } finally {
      inFlight.current = false;
      setBusy(false);
    }
  }

  function apply(v: Extract<View, { kind: "preview" }>) {
    const { values, sources } = chosenValues(v.preview, v.chosen);
    const fields = Object.keys(values) as EnrichField[];
    if (fields.length) {
      onApply(values, sources, askedIsbn);
      const onMedia = fields.some((f) => f === "keywords" || f === "cover");
      toast.success(t("applied", { fields: fields.map(fieldLabel).join(", ") }) + (onMedia ? ` ${t("onMediaTab")}` : ""));
    }
    setView({ kind: "ended" });
  }

  const dismiss = () => setView({ kind: "ended" });

  return (
    <div className="af-fields">
      <div className="ccf-line ccf-line--field">
        <div>{field}</div>
        <button
          type="button"
          onClick={() => void run()}
          disabled={disabled || busy || !parsed.ok}
          title={parsed.ok ? undefined : t("needIsbn")}
          className={BTN_SECONDARY}
        >
          {busy ? <ButtonBusy label={t("fetching")} /> : t("fetchByIsbn")}
        </button>
      </div>

      <div aria-live="polite" className="ccf-answers">
        {steps && (
          <ol className="ccf-sources" aria-label={t("stepsLabel")}>
            {STEP_ORDER.map((id) => (
              <li key={id} data-tone={steps[id].state}>
                <span>{t(`step.name.${id}`)}:</span> <span>{steps[id].text}</span>
              </li>
            ))}
          </ol>
        )}

        {duplicates.length > 0 && (
          <div className="af-note af-note--wait">
            <p className="af-note-title">{t("duplicate")}</p>
            <ul>
              {duplicates.map((d) => (
                <li key={d.id}>
                  <Link href={`/admin/catalogs/edit/${d.id}`} target="_blank" className="adm-link">{d.title}</Link>
                  {d.author ? ` · ${d.author}` : ""}
                </li>
              ))}
            </ul>
          </div>
        )}

        {view.kind === "mismatch" && (
          <div role="alert" className="af-note af-note--wait">
            <p className="af-note-title">{t("mismatchTitle")}</p>
            <p>{t("titleMismatch", { found: view.foundTitle, source: providerName(view.provider) })}</p>
            <p>{t("mismatchCurrent", { title: recordTitle })}</p>
            <div className="ccf-acts">
              {/* A deliberate override: it still goes to the preview, never straight into the form. */}
              <button type="button" className={BTN_SECONDARY} onClick={() => {
                const groups = classifyLookup(view.foundTitle, view.candidates, []);
                if (groups.kind === "ambiguous") setView({ kind: "editions", groups: groups.groups });
                else openPreview(view.candidates, false);
              }}>
                {t("useAnyway")}
              </button>
              <button type="button" className={BTN_QUIET} onClick={dismiss}>{t("dismiss")}</button>
            </div>
          </div>
        )}

        {view.kind === "editions" && (
          <section aria-labelledby="isbn-editions-heading">
            <h3 id="isbn-editions-heading" className="adm-title">{t("editionsTitle")}</h3>
            <p className="adm-meta">{t("editionsBody")}</p>
            <ul className="af-rows mt-4">
              {view.groups.map((g) => {
                const c = g.candidates[0];
                return (
                  <li key={g.key} className="ccf-found">
                    <CandidateCover source={c.coverSource} title={c.title} alt={ti("coverAlt", { title: c.title })} />
                    <div>
                      <p className="adm-title">{c.subtitle ? `${c.title}: ${c.subtitle}` : c.title}</p>
                      {c.authors.length > 0 && <p>{c.authors.join(", ")}</p>}
                      <p>{[g.publisher, g.year].filter(Boolean).join(" · ") || "—"}</p>
                      <p className="adm-meta">
                        {[...new Set(g.candidates.map((x) => providerName(x.provider)))].join(", ")} · {t("identityExact")}
                      </p>
                    </div>
                    <button type="button" className={BTN_SECONDARY} onClick={() => openPreview(g.candidates, false)}>
                      {t("useEdition")}
                    </button>
                  </li>
                );
              })}
            </ul>
            <button type="button" className={BTN_QUIET} onClick={dismiss}>{t("dismiss")}</button>
          </section>
        )}

        {view.kind === "preview" && (
          <section aria-labelledby="isbn-preview-heading" className="ccf-tool">
            <h3 id="isbn-preview-heading" className="adm-title">{t("previewTitle")}</h3>
            {view.partial && <p className="ccf-wait">{t("partialNote")}</p>}
            {(["safe", "review"] as const).map((section) =>
              view.preview[section].length === 0 ? null : (
                <fieldset key={section}>
                  <legend className={section === "review" ? "ccf-wait" : "ccf-ok"}>{t(`section.${section}`)}</legend>
                  {view.preview[section].map((item) => (
                    <label key={item.field} className="af-choice">
                      <input
                        type="checkbox"
                        checked={view.chosen.has(item.field)}
                        onChange={(e) => {
                          const chosen = new Set(view.chosen);
                          if (e.target.checked) chosen.add(item.field);
                          else chosen.delete(item.field);
                          setView({ ...view, chosen });
                        }}
                      />
                      <span>
                        <b>{fieldLabel(item.field)}</b>
                        <span className="ccf-quiet"> · {t("found", { source: providerName(item.source) })}</span>
                        {section === "review" && item.preselected && <span className="ccf-quiet"> ({t("derived")})</span>}
                        {section === "review" && <small className="line-clamp-2">{t("current")}: {show(item.field, item.current)}</small>}
                        <span className="line-clamp-3">{show(item.field, item.found)}</span>
                      </span>
                    </label>
                  ))}
                </fieldset>
              ),
            )}
            <div>
              <p className="adm-title">{t("section.noTrusted")}</p>
              <p className="adm-meta">
                {view.preview.noTrusted.map((f) => t(`noTrustedField.${f}`)).join(", ")} — {t("noTrustedBody")}
              </p>
            </div>
            <div className="ccf-acts">
              <button type="button" className={BTN_PRIMARY} disabled={view.chosen.size === 0} onClick={() => apply(view)}>
                {t("applySelected", { count: view.chosen.size })}
              </button>
              <button type="button" className={BTN_QUIET} onClick={dismiss}>{t("discard")}</button>
            </div>
          </section>
        )}
      </div>
    </div>
  );
}
