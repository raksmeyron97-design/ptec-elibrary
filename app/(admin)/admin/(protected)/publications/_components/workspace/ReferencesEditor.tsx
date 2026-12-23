"use client";

import { useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import { lookupDoiMetadata } from "@/app/actions/publication-workspace";
import { ConfirmDialog } from "@/components/admin/kit";
import { ButtonBusy, Field } from "@/components/admin/kit/form";
import type { PublicationReference } from "@/lib/publications";
import { MAX_PUBLICATION_REFERENCES, createPublicationReferenceId, normalizeDoi } from "@/lib/publications/citations";
import type { StructuredReferenceMetadata } from "@/lib/publications/reference-metadata";
import { LINK, MUTED, SECONDARY } from "../../../journals/_components/styles";
import PasteReferencesDialog from "./PasteReferencesDialog";
import ReferenceDetailsForm from "./ReferenceDetailsForm";
import { MoveButtons, PHONE_TEXT, PartHead, Quiet, moved } from "./parts";
import { referenceSearchText, renumber } from "./shared";

/** Fewer than this can be found by eye. */
const SEARCH_FROM = 12;

type Lookup =
  | { phase: "idle" | "loading" }
  | { phase: "problem"; message: string }
  | { phase: "ready"; formatted: string; doi: string; meta: StructuredReferenceMetadata };

export default function ReferencesEditor({
  references,
  counts,
  onChange,
  onDelete,
  announce,
}: {
  references: PublicationReference[];
  /** How often each reference is cited, over both abstracts. */
  counts: Record<string, number>;
  onChange: (references: PublicationReference[]) => void;
  /** The parent also takes its citations out of the abstracts. */
  onDelete: (id: string) => void;
  announce: (message: string) => void;
}) {
  const t = useTranslations("adminArticles.form.text");
  const ta = useTranslations("adminArticles");
  const tj = useTranslations("adminJournals");
  const [q, setQ] = useState("");
  const [openId, setOpenId] = useState<string | null>(null);
  const [adding, setAdding] = useState(false);
  const [pasting, setPasting] = useState(false);
  const [deletingId, setDeletingId] = useState<string | null>(null);
  const [doi, setDoi] = useState("");
  const [lookup, setLookup] = useState<Lookup>({ phase: "idle" });
  const asked = useRef(0);

  const full = references.length >= MAX_PUBLICATION_REFERENCES;
  const term = q.trim().toLocaleLowerCase("en");
  const shown = references.map((reference, index) => ({ reference, index })).filter(({ reference }) => !term || referenceSearchText(reference).includes(term));
  const deleting = references.findIndex((r) => r.id === deletingId);

  function append(reference: Omit<PublicationReference, "id" | "index">) {
    const id = createPublicationReferenceId();
    onChange(renumber([...references, { ...reference, id, index: 0 }]));
    setOpenId(id);
    setAdding(false);
    setQ("");
    setDoi("");
    setLookup({ phase: "idle" });
    requestAnimationFrame(() => document.getElementById(`ref-row-${id}`)?.querySelector("textarea")?.focus());
  }

  async function lookUp() {
    if (!doi.trim() || lookup.phase === "loading") return;
    const wanted = normalizeDoi(doi)?.toLowerCase();
    const same = wanted ? references.findIndex((r) => r.doi?.toLowerCase() === wanted) : -1;
    if (same >= 0) {
      setLookup({ phase: "problem", message: t("doi.duplicate", { n: same + 1 }) });
      return;
    }
    const mine = ++asked.current;
    setLookup({ phase: "loading" });
    const res = await lookupDoiMetadata(doi.trim()).catch(() => ({ status: "unavailable" as const }));
    // The DOI was changed while Crossref was asked about the old one.
    if (mine !== asked.current) return;
    if (res.status === "ok") setLookup({ phase: "ready", formatted: res.formatted, doi: res.doi, meta: res.metadata });
    else {
      const status = res.status === "invalid" || res.status === "not_found" || res.status === "rate_limited" ? res.status : "unavailable";
      setLookup({ phase: "problem", message: t(`doi.${status}`) });
    }
  }

  return (
    <Quiet className="px-5 py-6">
      <PartHead id="pf-field-references" title={t("references")} hint={t("referencesHint")}>
        <button type="button" className={SECONDARY} disabled={full} onClick={() => setPasting(true)}>
          {t("paste")}
        </button>
        <button
          type="button"
          className={SECONDARY}
          disabled={full}
          aria-expanded={adding}
          onClick={() => {
            setAdding((v) => !v);
            if (!adding) requestAnimationFrame(() => document.getElementById("new-reference-doi")?.focus());
          }}
        >
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("addReference")}
        </button>
      </PartHead>
      {full && <p className={`mt-2 ${MUTED}`}>{t("full", { max: MAX_PUBLICATION_REFERENCES })}</p>}

      {adding && (
        <div className="mt-4 rounded-lg bg-paper p-4">
          <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
            <Field label={t("doiLabel")} htmlFor="new-reference-doi" error={lookup.phase === "problem" ? lookup.message : undefined} className="flex-1">
              {(p) => (
                <input
                  {...p}
                  className={`${p.className} ${PHONE_TEXT}`}
                  value={doi}
                  autoComplete="off"
                  spellCheck={false}
                  onChange={(e) => {
                    asked.current++;
                    setDoi(e.target.value);
                    setLookup({ phase: "idle" });
                  }}
                  onKeyDown={(e) => {
                    if (e.key !== "Enter") return;
                    e.preventDefault();
                    void lookUp();
                  }}
                />
              )}
            </Field>
            <button type="button" className={`${SECONDARY} sm:mt-[26px]`} disabled={!doi.trim() || lookup.phase === "loading"} onClick={() => void lookUp()}>
              {lookup.phase === "loading" ? <ButtonBusy label={t("lookupBusy")} /> : t("lookup")}
            </button>
          </div>
          {lookup.phase === "ready" && (
            <div role="status" className="mt-4 border-t border-divider pt-4">
              <p className="break-words text-sm leading-6 text-text-heading">{lookup.formatted}</p>
              <button type="button" className={`${SECONDARY} mt-3`} onClick={() => append({ text: lookup.formatted, doi: lookup.doi, meta: lookup.meta })}>
                {t("useIt")}
              </button>
            </div>
          )}
          <button type="button" className={`${LINK} mt-2 min-h-11 cursor-pointer text-sm`} onClick={() => append({ text: "" })}>
            {t("manual")}
          </button>
        </div>
      )}

      {references.length > SEARCH_FROM && (
        <input
          type="search"
          value={q}
          onChange={(e) => setQ(e.target.value)}
          onKeyDown={(e) => {
            if (e.key === "Enter") e.preventDefault();
          }}
          aria-label={t("searchReferences")}
          placeholder={t("searchReferences")}
          className={`focus-field mt-4 h-12 w-full rounded-lg border border-divider bg-bg-surface px-3.5 text-sm hover:border-border-strong sm:h-11 ${PHONE_TEXT}`}
        />
      )}

      {shown.length === 0 ? (
        <p className={`mt-4 border-t border-divider pt-4 ${MUTED}`}>{references.length === 0 ? t("noReferences") : t("noMatch")}</p>
      ) : (
        <ol className="mt-4 divide-y divide-divider border-t border-divider">
          {shown.map(({ reference, index }) => {
            const n = index + 1;
            const open = openId === reference.id;
            return (
              <li key={reference.id} id={`ref-row-${reference.id}`} className="py-3.5 last:pb-0">
                <div className="flex items-start gap-3">
                  <span className="w-6 shrink-0 text-sm leading-6 tabular-nums text-text-muted">{n}</span>
                  <div className="min-w-0 flex-1">
                    <p className="break-words text-sm leading-6 text-text-heading [&:lang(km)]:leading-[1.75]">
                      {reference.text.trim() || <span className="text-warning-text">{t("noText")}</span>}
                    </p>
                    <p className="text-[13px] leading-6 text-text-muted">{counts[reference.id] ? t("cited") : t("notCited")}</p>
                  </div>
                  <button
                    type="button"
                    className={SECONDARY}
                    aria-expanded={open}
                    aria-label={open ? t("closeRef", { n }) : t("editRef", { n })}
                    onClick={() => setOpenId(open ? null : reference.id)}
                  >
                    {open ? t("close") : tj("editArticle")}
                  </button>
                </div>
                {open && (
                  <div className="mt-3 space-y-5 rounded-lg bg-paper p-4 sm:ml-9">
                    <ReferenceDetailsForm
                      reference={reference}
                      onPatch={(patch) => onChange(references.map((r) => (r.id === reference.id ? { ...r, ...patch } : r)))}
                    />
                    <div className="flex flex-wrap items-center gap-2 border-t border-divider pt-4">
                      <MoveButtons
                        id={`ref-${reference.id}`}
                        index={index}
                        count={references.length}
                        labels={{ up: t("up", { n }), down: t("down", { n }) }}
                        onMove={(by) => {
                          const next = moved(references, index, by);
                          if (!next) return;
                          onChange(renumber(next));
                          announce(t("moved", { n: n + by, total: references.length }));
                        }}
                      />
                      <button
                        type="button"
                        className="focus-field ml-auto min-h-11 cursor-pointer rounded-sm text-sm font-medium text-danger underline-offset-2 hover:underline"
                        onClick={() => setDeletingId(reference.id)}
                      >
                        {t("deleteRef")}
                      </button>
                    </div>
                  </div>
                )}
              </li>
            );
          })}
        </ol>
      )}

      <PasteReferencesDialog
        open={pasting}
        onClose={() => setPasting(false)}
        existingReferences={references}
        onImport={(added) => {
          onChange(renumber([...references, ...added]));
          announce(t("pasteDialog.imported", { count: added.length }));
        }}
      />
      <ConfirmDialog
        open={deleting >= 0}
        title={t("deleteTitle", { n: deleting + 1 })}
        description={deletingId && counts[deletingId] ? t("deleteCited", { count: counts[deletingId] }) : t("deleteUncited")}
        confirmLabel={ta("delete")}
        cancelLabel={tj("cancel")}
        onCancel={() => setDeletingId(null)}
        onConfirm={() => {
          if (deletingId) onDelete(deletingId);
          setDeletingId(null);
          announce(t("deleted"));
          document.getElementById("pf-field-references")?.focus();
        }}
      />
    </Quiet>
  );
}
