"use client";

import { useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Search } from "lucide-react";

import { createJournal, lookupJournal } from "@/app/actions/journals";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { useToast } from "@/components/admin/kit";
import { ButtonBusy, Field, focusFirstInvalidAfterPaint } from "@/components/admin/kit/form";
import type { JournalLookupResult, JournalSuggestion, LookupSource } from "@/lib/journals/lookup";
import { journalSlugFromTitle } from "@/lib/journals/slug";
import { isValidIssn } from "@/lib/seo/identifiers";
import { LOOKUP_FIELD_LABEL } from "./lookup-fields";
import { SPINNER, SteadyLabel } from "./motion";
import { LINK, MUTED, PANEL, PRIMARY, SECONDARY, SECTION_TITLE } from "./styles";

type Key = keyof JournalSuggestion;
const KEYS = Object.keys(LOOKUP_FIELD_LABEL) as Key[];

/**
 * A new journal starts from its ISSN: the registries fill in what they know,
 * the librarian unticks what looks wrong, and the rest is done on the edit
 * page. It is always saved as a draft. A journal with no ISSN, or one neither
 * registry knows, starts from its title instead.
 *
 * `articleName` is the name articles already use ("Create this journal" on
 * Names to match). It is kept as another name of the new journal, so those
 * articles are linked even when the registry spells the title differently.
 */
export default function NewJournal({ articleName }: { articleName?: string }) {
  const t = useTranslations("adminJournals");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const allowed = useCan("journals.create");
  const resultRef = useRef<HTMLFormElement>(null);

  const [issn, setIssn] = useState("");
  const [issnError, setIssnError] = useState<string>();
  const [message, setMessage] = useState("");
  const [busy, setBusy] = useState<"lookup" | "create" | null>(null);
  const [found, setFound] = useState<JournalLookupResult | null>(null);
  const [unticked, setUnticked] = useState<ReadonlySet<Key>>(new Set());
  const [byHand, setByHand] = useState(false);
  /** A valid ISSN neither registry knows: still the journal's own number. */
  const [unknownIssn, setUnknownIssn] = useState<string | null>(null);
  const [title, setTitle] = useState(articleName ?? "");
  const [titleError, setTitleError] = useState<string>();

  const sourceName = (s: LookupSource) => (s === "crossref" ? t("sourceCrossref") : t("sourceIssnPortal"));
  const suggested = found ? KEYS.filter((k) => found.suggestion[k] !== undefined) : [];
  const picked = suggested.filter((k) => !unticked.has(k));
  const askTitle = byHand || (!!found && !picked.includes("title"));
  const open = byHand || !!found;

  /** The looked-up number when no registry said whether it is the print or the online one. */
  const looseIssn = found && ![found.suggestion.print_issn, found.suggestion.e_issn].includes(found.issn) ? found.issn : null;

  function focusResult() {
    requestAnimationFrame(() => resultRef.current?.querySelector<HTMLElement>("h2")?.focus());
  }

  async function lookUp(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!isValidIssn(issn)) {
      setIssnError(t("errorIssnInvalid"));
      return;
    }
    setBusy("lookup");
    setMessage("");
    const res = await lookupJournal(issn);
    setBusy(null);
    if (!res.ok) {
      setIssnError(t(res.error));
      return;
    }
    const r = res.data;
    const known = Object.keys(r.suggestion).length > 0;
    setUnticked(new Set());
    setFound(known ? r : null);
    setByHand(!known);
    setUnknownIssn(known ? null : r.issn);
    setMessage(
      [
        ...r.unavailable.map((s) => t("lookupUnavailable", { source: sourceName(s) })),
        !known && r.unavailable.length < 2 ? t("lookupNothing", { issn: r.issn }) : "",
      ]
        .filter(Boolean)
        .join(" "),
    );
    focusResult();
  }

  function startByHand() {
    setFound(null);
    setByHand(true);
    setIssn("");
    setUnknownIssn(null);
    setMessage("");
    setIssnError(undefined);
    requestAnimationFrame(() => resultRef.current?.querySelector<HTMLElement>("input")?.focus());
  }

  async function create(e: React.FormEvent) {
    e.preventDefault();
    if (busy || !allowed) return;
    const values: JournalSuggestion = {};
    for (const k of picked) (values as Record<Key, unknown>)[k] = found?.suggestion[k];
    const name = (askTitle ? title : values.title ?? "").trim();
    if (!name) {
      setTitleError(found ? t("errorTitleNew") : t("errorTitleRequired"));
      focusFirstInvalidAfterPaint(() => resultRef.current);
      return;
    }
    setBusy("create");
    // A number neither registry placed is kept as "medium not stated", never
    // guessed to be the online or the print one.
    const res = await createJournal({
      ...values,
      title: name,
      slug: journalSlugFromTitle(name),
      issn: found ? looseIssn : unknownIssn,
      aliases: articleName ? [articleName] : [],
      metadata_source: found?.sources.includes("crossref") ? "crossref" : found ? "issn_portal" : "manual",
      is_published: false,
      is_indexable: true,
    });
    if (!res.ok) {
      setBusy(null);
      if (askTitle) setTitleError(t(res.error));
      toast.error(t(res.error));
      return;
    }
    toast.success(t("newCreated"));
    router.push(`/admin/journals/${res.data.id}`);
    router.refresh();
  }

  const country = (code: string) => {
    try {
      return new Intl.DisplayNames([locale], { type: "region" }).of(code) ?? code;
    } catch {
      return code;
    }
  };
  const show = (k: Key) => {
    const v = found?.suggestion[k];
    if (Array.isArray(v)) return v.join("; ");
    return k === "country" && v ? country(v) : v;
  };
  const row = "grid grid-cols-[20px_minmax(0,1fr)] items-start gap-x-6 gap-y-0.5 px-5 py-3.5 text-sm leading-6 sm:grid-cols-[20px_150px_minmax(0,1fr)_auto]";

  return (
    <div className="space-y-5">
      <form onSubmit={lookUp} noValidate className={`${PANEL} p-5 sm:p-6`}>
        {articleName && <p className={`mb-4 ${MUTED}`}>{t("newForName", { name: articleName })}</p>}
        <div className="flex flex-col gap-3 sm:flex-row sm:items-start">
          <Field label="ISSN" error={issnError} className="flex-1">
            {(p) => (
              <input
                {...p}
                className={`${p.className} max-sm:text-base`}
                value={issn}
                autoComplete="off"
                spellCheck={false}
                maxLength={20}
                disabled={!allowed || busy !== null}
                onChange={(e) => {
                  setIssn(e.target.value);
                  setIssnError(undefined);
                }}
              />
            )}
          </Field>
          {/* One main button at a time: once there is a draft to create, that is it. */}
          <button type="submit" className={`${open ? SECONDARY : PRIMARY} sm:mt-[26px]`} disabled={!allowed || busy !== null}>
            <SteadyLabel
              show={busy === "lookup" ? "busy" : "idle"}
              faces={{
                idle: { icon: <Search className="h-4 w-4" aria-hidden="true" />, text: t("newLookup") },
                busy: { icon: SPINNER, text: t("lookupBusy") },
              }}
            />
          </button>
        </div>
        <p className={`mt-3 ${MUTED}`}>
          {t("newIssnHint")}{" "}
          <button type="button" className={LINK} onClick={startByHand} disabled={!allowed || busy !== null}>
            {t("newNoIssn")}
          </button>
        </p>
        <p aria-live="polite" className={message ? "mt-3 text-sm leading-6 text-text-body [&:lang(km)]:leading-[1.75]" : "sr-only"}>
          {message}
        </p>
      </form>

      {open && (
        <form ref={resultRef} onSubmit={create} noValidate className={PANEL} aria-labelledby="new-journal-values">
          <div className="px-5 py-4">
            <h2 id="new-journal-values" tabIndex={-1} className={`${SECTION_TITLE} outline-none`}>
              {found ? t("newFound") : t("newByHand")}
            </h2>
            <p className={`mt-1 ${MUTED}`}>{found ? t("newFoundHint") : t("newByHandHint")}</p>
          </div>

          {found && (
            <ul className="adm-facts divide-y divide-divider border-t border-divider">
              {suggested.map((k) => (
                <li key={k}>
                  <label className={`${row} cursor-pointer`}>
                    <input
                      type="checkbox"
                      className="focus-field mt-1 h-4 w-4 rounded border-divider accent-admin-accent"
                      checked={!unticked.has(k)}
                      disabled={busy !== null}
                      onChange={() =>
                        setUnticked((prev) => {
                          const next = new Set(prev);
                          if (!next.delete(k)) next.add(k);
                          return next;
                        })
                      }
                    />
                    <span className="font-medium text-text-heading">{t(LOOKUP_FIELD_LABEL[k])}</span>
                    <span className="break-words text-text-heading max-sm:col-start-2">{show(k)}</span>
                    <span className="text-[13px] text-text-muted max-sm:col-start-2">{sourceName(found.origins[k] ?? "issn_portal")}</span>
                  </label>
                </li>
              ))}
              {looseIssn && (
                <li className={row}>
                  <span />
                  <span className="font-medium text-text-heading">ISSN</span>
                  <span className="text-text-heading max-sm:col-start-2">{looseIssn}</span>
                  <span className="text-[13px] text-text-muted max-sm:col-start-2">{t("sourceTyped")}</span>
                </li>
              )}
            </ul>
          )}

          {askTitle && (
            <div className="border-t border-divider p-5">
              <Field label={t("fieldTitle")} required error={titleError}>
                {(p) => (
                  <input
                    {...p}
                    className={`${p.className} max-sm:text-base`}
                    value={title}
                    maxLength={300}
                    disabled={busy !== null}
                    onChange={(e) => {
                      setTitle(e.target.value);
                      setTitleError(undefined);
                    }}
                  />
                )}
              </Field>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 border-t border-divider px-5 py-4">
            <p className={MUTED}>{t("newDraftNote")}</p>
            <div className="ml-auto flex flex-wrap gap-2.5">
              <Link href="/admin/journals" className={SECONDARY}>
                {t("cancel")}
              </Link>
              <button type="submit" className={PRIMARY} disabled={!allowed || busy !== null}>
                {busy === "create" ? <ButtonBusy label={t("saving")} /> : t("newCreate")}
              </button>
            </div>
          </div>
        </form>
      )}
    </div>
  );
}
