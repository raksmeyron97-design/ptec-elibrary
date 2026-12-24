"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Plus } from "lucide-react";

import {
  getPublicationAffiliations,
  searchPublicationAuthors,
  upsertPublicationAffiliation,
  upsertPublicationAuthor,
} from "@/app/actions/publications";
import { getPtecStaffFlags, setAuthorPtecStaff } from "@/app/actions/article-doi";
import { ButtonBusy, ERROR_CLASS, Field } from "@/components/admin/kit/form";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import type { PublicationAffiliation, PublicationAuthor } from "@/lib/publications";
import { PAIR } from "../../journals/_components/FormParts";
import { LINK, MUTED, RECORD_TITLE, SECONDARY } from "../../journals/_components/styles";
import { MoveButtons, PHONE_TEXT, Quiet, TextField, moved } from "./workspace/parts";

export type AuthorshipRow = {
  author: PublicationAuthor;
  is_corresponding: boolean;
  affiliation_ids: string[];
};

const CHECKBOX = "focus-field h-[18px] w-[18px] cursor-pointer rounded border-divider accent-admin-accent";
const reasonOf = (e: unknown) => (e instanceof Error ? e.message : String(e));

/** Who wrote the article, in the order it prints them, and the institution of each. */
export default function AuthorshipEditor({
  value,
  onChange,
  disabled = false,
}: {
  value: AuthorshipRow[];
  onChange: (rows: AuthorshipRow[]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("adminArticles.form.authors");
  const tf = useTranslations("adminArticles.form");
  const tj = useTranslations("adminJournals");
  const [institutions, setInstitutions] = useState<PublicationAffiliation[]>([]);
  const [adding, setAdding] = useState(false);
  const [openId, setOpenId] = useState<string | null>(null);
  const [announcement, setAnnouncement] = useState("");

  useEffect(() => {
    getPublicationAffiliations()
      .then(({ data }) => setInstitutions(data ?? []))
      .catch(() => undefined);
  }, []);

  // PTEC staff (0162) is a fact about the PERSON — it lists them under "PTEC
  // authors in this journal" on every journal page — so it is read and saved
  // per author, at once, not with this article.
  const [staff, setStaff] = useState<Record<string, boolean>>({});
  const [staffError, setStaffError] = useState(false);
  const idsKey = value.map((r) => r.author.id).sort().join(",");
  useEffect(() => {
    if (!idsKey) return;
    let cancelled = false;
    getPtecStaffFlags(idsKey.split(","))
      .then((flags) => {
        if (!cancelled) setStaff((prev) => ({ ...prev, ...flags }));
      })
      .catch(() => undefined);
    return () => {
      cancelled = true;
    };
  }, [idsKey]);

  async function markStaff(id: string, on: boolean) {
    setStaffError(false);
    setStaff((prev) => ({ ...prev, [id]: on }));
    const ok = await setAuthorPtecStaff(id, on).then((r) => r.ok, () => false);
    if (ok) return;
    setStaff((prev) => ({ ...prev, [id]: !on }));
    setStaffError(true);
  }

  const patch = (index: number, change: Partial<AuthorshipRow>) => onChange(value.map((r, i) => (i === index ? { ...r, ...change } : r)));
  const nameOf = (id: string) => institutions.find((a) => a.id === id)?.name;

  function add(author: PublicationAuthor) {
    if (value.some((r) => r.author.id === author.id)) return;
    onChange([...value, { author, is_corresponding: false, affiliation_ids: [] }]);
  }

  return (
    <Quiet className="space-y-4">
      <div className="flex flex-wrap items-end gap-2.5">
        <AuthorSearch onPick={add} chosen={value} disabled={disabled} />
        <button type="button" className={SECONDARY} disabled={disabled} aria-expanded={adding} onClick={() => setAdding((v) => !v)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("newAuthor")}
        </button>
      </div>

      {adding && (
        <NewAuthor
          onCancel={() => setAdding(false)}
          onCreated={(author) => {
            add(author);
            setAdding(false);
          }}
        />
      )}

      <p className="sr-only" aria-live="polite">
        {announcement}
      </p>

      {value.length === 0 ? (
        <p className={`border-t border-divider pt-4 ${MUTED}`}>{t("none")}</p>
      ) : (
        <ol className="divide-y divide-divider border-t border-divider">
          {value.map((row, i) => {
            const open = openId === row.author.id;
            const named = row.affiliation_ids.map(nameOf).filter(Boolean).join("; ");
            return (
              <li key={row.author.id} className="py-3.5 last:pb-0">
                <div className="flex flex-wrap items-start gap-x-3 gap-y-2">
                  <span className="w-5 shrink-0 text-sm leading-7 tabular-nums text-text-muted">{i + 1}</span>
                  <div className="min-w-0 flex-1 basis-48">
                    <p className={RECORD_TITLE}>{row.author.full_name}</p>
                    {row.author.full_name_km && (
                      <p lang="km" className={MUTED}>
                        {row.author.full_name_km}
                      </p>
                    )}
                    <p className="text-[13px] leading-6 text-text-muted">
                      {named || (row.affiliation_ids.length > 0 ? "" : t("noInstitution"))}
                    </p>
                    <div className="mt-1 flex flex-wrap gap-x-5">
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-text-body sm:min-h-9">
                        <input
                          type="checkbox"
                          className={CHECKBOX}
                          checked={row.is_corresponding}
                          disabled={disabled}
                          onChange={(e) => patch(i, { is_corresponding: e.target.checked })}
                        />
                        {t("corresponding")}
                        <span className="sr-only">: {row.author.full_name}</span>
                      </label>
                      <label className="inline-flex min-h-11 cursor-pointer items-center gap-2.5 text-sm text-text-body sm:min-h-9">
                        <input
                          type="checkbox"
                          className={CHECKBOX}
                          checked={staff[row.author.id] === true}
                          disabled={disabled || !(row.author.id in staff)}
                          onChange={(e) => void markStaff(row.author.id, e.target.checked)}
                        />
                        {t("ptecStaff")}
                        <span className="sr-only">: {row.author.full_name}</span>
                      </label>
                    </div>
                  </div>
                  <div className="ml-auto flex gap-2">
                    <MoveButtons
                      id={`author-${row.author.id}`}
                      index={i}
                      count={value.length}
                      labels={{ up: t("up", { n: i + 1 }), down: t("down", { n: i + 1 }) }}
                      disabled={disabled}
                      onMove={(by) => {
                        const next = moved(value, i, by);
                        if (!next) return;
                        onChange(next);
                        setAnnouncement(t("moved", { name: row.author.full_name, n: i + by + 1 }));
                      }}
                    />
                    <button type="button" className={SECONDARY} disabled={disabled} aria-expanded={open} onClick={() => setOpenId(open ? null : row.author.id)}>
                      {open ? tf("text.close") : tj("editArticle")}
                      <span className="sr-only">: {row.author.full_name}</span>
                    </button>
                  </div>
                </div>
                {open && (
                  <Institutions
                    ids={row.affiliation_ids}
                    all={institutions}
                    disabled={disabled}
                    onChange={(ids) => patch(i, { affiliation_ids: ids })}
                    onCreated={(created) => {
                      setInstitutions((prev) =>
                        prev.some((a) => a.id === created.id) ? prev : [...prev, created].sort((a, b) => a.name.localeCompare(b.name)),
                      );
                    }}
                    onRemoveAuthor={() => {
                      setOpenId(null);
                      onChange(value.filter((_, x) => x !== i));
                      document.getElementById("pf-field-authors")?.focus();
                    }}
                  />
                )}
              </li>
            );
          })}
        </ol>
      )}
      {staffError && (
        <p role="alert" className={ERROR_CLASS}>
          {t("ptecFailed")}
        </p>
      )}
      {value.length > 0 && <p className="text-[13px] leading-6 text-text-muted [&:lang(km)]:leading-[1.75]">{t("ptecHint")}</p>}
    </Quiet>
  );
}

/** Find an author the library has. The list opens under the field; Tab and the arrow keys reach it. */
function AuthorSearch({ onPick, chosen, disabled }: { onPick: (a: PublicationAuthor) => void; chosen: AuthorshipRow[]; disabled: boolean }) {
  const t = useTranslations("adminArticles.form.authors");
  const [q, setQ] = useState("");
  const [open, setOpen] = useState(false);
  const [results, setResults] = useState<PublicationAuthor[] | "searching" | "failed">([]);
  const root = useRef<HTMLDivElement>(null);
  const field = useRef<HTMLInputElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const asked = useRef(0);

  useEffect(
    () => () => {
      if (timer.current) clearTimeout(timer.current);
    },
    [],
  );

  function search(text: string) {
    setQ(text);
    if (timer.current) clearTimeout(timer.current);
    const mine = ++asked.current;
    if (!text.trim()) {
      setOpen(false);
      return;
    }
    setResults("searching");
    setOpen(true);
    timer.current = setTimeout(async () => {
      const found = await searchPublicationAuthors(text).catch(() => ({ data: null }));
      // An answer to an earlier question must not replace a later one.
      if (mine === asked.current) setResults(found.data ?? "failed");
    }, 250);
  }

  function step(from: EventTarget, by: 1 | -1) {
    const stops = Array.from(root.current?.querySelectorAll<HTMLElement>("input, li button:not([disabled])") ?? []);
    stops[stops.indexOf(from as HTMLElement) + by]?.focus();
  }

  const message =
    results === "searching" ? t("searching") : results === "failed" ? t("searchFailed") : results.length === 0 ? t("noneFound") : null;

  return (
    <div
      ref={root}
      className="relative min-w-0 flex-1 basis-60"
      onBlur={(e) => {
        if (!e.currentTarget.contains(e.relatedTarget)) setOpen(false);
      }}
      onKeyDown={(e) => {
        if (e.key === "Enter" && e.target === field.current) e.preventDefault();
        if (!open) return;
        if (e.key === "ArrowDown" || e.key === "ArrowUp") {
          e.preventDefault();
          step(e.target, e.key === "ArrowDown" ? 1 : -1);
        } else if (e.key === "Escape") {
          setOpen(false);
          field.current?.focus();
        }
      }}
    >
      <Field label={t("add")} htmlFor="pf-field-authors">
        {(p) => (
          <input
            {...p}
            ref={field}
            type="text"
            className={`${p.className} ${PHONE_TEXT}`}
            value={q}
            autoComplete="off"
            placeholder={t("searchPlaceholder")}
            disabled={disabled}
            onChange={(e) => search(e.target.value)}
            onFocus={() => setOpen(q.trim() !== "")}
          />
        )}
      </Field>
      <p className="sr-only" aria-live="polite">
        {open ? (message ?? t("resultsFound", { count: results.length })) : ""}
      </p>
      {open && (
        <div className="absolute inset-x-0 top-full z-40 mt-1.5 max-h-72 overflow-y-auto rounded-lg border border-divider bg-bg-surface p-1.5 shadow-lg">
          {message !== null || typeof results === "string" ? (
            <p className={`px-3 py-2.5 ${MUTED}`}>{message}</p>
          ) : (
            <ul>
              {results.map((a) => {
                const already = chosen.some((r) => r.author.id === a.id);
                return (
                  <li key={a.id}>
                    <button
                      type="button"
                      disabled={already}
                      onClick={() => {
                        onPick(a);
                        search("");
                        field.current?.focus();
                      }}
                      className="focus-field flex min-h-11 w-full cursor-pointer flex-wrap items-center gap-x-3 rounded-md px-3 py-1.5 text-left text-sm text-text-heading hover:bg-paper disabled:cursor-default disabled:text-text-muted"
                    >
                      {a.full_name}
                      {a.full_name_km && <span lang="km">{a.full_name_km}</span>}
                      <span className="text-[13px] text-text-muted">{already ? t("already") : a.orcid}</span>
                    </button>
                  </li>
                );
              })}
            </ul>
          )}
        </div>
      )}
    </div>
  );
}

function NewAuthor({ onCreated, onCancel }: { onCreated: (a: PublicationAuthor) => void; onCancel: () => void }) {
  const t = useTranslations("adminArticles.form.authors");
  const [form, setForm] = useState({ full_name: "", full_name_km: "", orcid: "", email: "" });
  const set = (key: keyof typeof form) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  return (
    <InlineForm
      required={form.full_name}
      requiredMessage={t("nameRequired")}
      submitLabel={t("create")}
      failed={(reason) => t("createFailed", { reason })}
      onCancel={onCancel}
      submit={async () => {
        const { data, error } = await upsertPublicationAuthor(form);
        if (!data) throw new Error(error ?? "");
        onCreated(data);
      }}
      name={(error) => <TextField id="new-author-name" label={t("nameEn")} lang="en" value={form.full_name} onChange={set("full_name")} error={error} />}
    >
      <TextField label={t("nameEn")} lang="km" value={form.full_name_km} onChange={set("full_name_km")} />
      <TextField label="ORCID" value={form.orcid} onChange={set("orcid")} placeholder="0000-0000-0000-0000" />
      <TextField label={t("email")} type="email" value={form.email} onChange={set("email")} hint={t("emailHint")} />
    </InlineForm>
  );
}

/** One author's institutions on this article, and the way to take the author off it. */
function Institutions({
  ids,
  all,
  disabled,
  onChange,
  onCreated,
  onRemoveAuthor,
}: {
  ids: string[];
  all: PublicationAffiliation[];
  disabled: boolean;
  onChange: (ids: string[]) => void;
  onCreated: (a: PublicationAffiliation) => void;
  onRemoveAuthor: () => void;
}) {
  const t = useTranslations("adminArticles.form.authors");
  const tf = useTranslations("adminArticles.form");
  const tj = useTranslations("adminJournals");
  const [creating, setCreating] = useState(false);
  const [form, setForm] = useState({ name: "", name_km: "", city: "", country: "" });
  const set = (key: keyof typeof form) => (value: string) => setForm((prev) => ({ ...prev, [key]: value }));
  const chosen = ids.map((id) => all.find((a) => a.id === id)).filter((a) => a !== undefined);

  return (
    <div className="mt-3 space-y-4 rounded-lg bg-paper p-4 sm:ml-8">
      <div>
        <p className="text-sm font-medium text-text-body">{t("institutions")}</p>
        {chosen.length === 0 ? (
          <p className={MUTED}>{t("noInstitution")}</p>
        ) : (
          <ul className="divide-y divide-divider">
            {chosen.map((a) => (
              <li key={a.id} className="flex items-center justify-between gap-3 text-sm text-text-heading">
                <span className="min-w-0 py-1.5">{a.name}</span>
                <button type="button" className={`${LINK} min-h-11 cursor-pointer`} disabled={disabled} onClick={() => onChange(ids.filter((id) => id !== a.id))}>
                  <span aria-hidden="true">{tf("media.remove")}</span>
                  <span className="sr-only">{t("removeInstitution", { name: a.name })}</span>
                </button>
              </li>
            ))}
          </ul>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2.5">
        <div className="min-w-0 flex-1 basis-56">
          <SearchableSelect
            menuClassName="adm-menu"
            name="add_institution"
            options={all.filter((a) => !ids.includes(a.id)).map((a) => ({ value: a.id, label: a.name }))}
            value=""
            onChange={(id) => onChange([...ids, id])}
            placeholder={t("chooseInstitution")}
            ariaLabel={t("addInstitution")}
            disabled={disabled}
            chevron="down"
            searchPlaceholder={tj("searchOptions")}
            searchLabel={tj("searchIn", { field: t("institutions") })}
            noResultsText={tj("noOptions")}
          />
        </div>
        <button type="button" className={SECONDARY} disabled={disabled} aria-expanded={creating} onClick={() => setCreating((v) => !v)}>
          <Plus className="h-4 w-4" aria-hidden="true" />
          {t("newInstitution")}
        </button>
      </div>
      {creating && (
        <InlineForm
          required={form.name}
          requiredMessage={t("institutionRequired")}
          submitLabel={t("createInstitution")}
          failed={(reason) => t("institutionFailed", { reason })}
          onCancel={() => setCreating(false)}
          submit={async () => {
            const { data, error } = await upsertPublicationAffiliation(form);
            if (!data) throw new Error(error ?? "");
            onCreated(data);
            if (!ids.includes(data.id)) onChange([...ids, data.id]);
            setForm({ name: "", name_km: "", city: "", country: "" });
            setCreating(false);
          }}
          name={(error) => <TextField label={t("institutionName")} lang="en" value={form.name} onChange={set("name")} error={error} />}
        >
          <TextField label={t("institutionName")} lang="km" value={form.name_km} onChange={set("name_km")} />
          <TextField label={t("city")} value={form.city} onChange={set("city")} />
          <TextField label={t("country")} value={form.country} onChange={set("country")} />
        </InlineForm>
      )}
      <button type="button" className="focus-field min-h-11 cursor-pointer rounded-sm text-sm font-medium text-danger underline-offset-2 hover:underline" disabled={disabled} onClick={onRemoveAuthor}>
        {t("remove")}
      </button>
    </div>
  );
}

/** A new record made without leaving the article. Not a <form>: it sits inside the article's own. */
function InlineForm({
  required,
  requiredMessage,
  submitLabel,
  failed,
  submit,
  onCancel,
  name,
  children,
}: {
  /** The one value that must be there. */
  required: string;
  requiredMessage: string;
  submitLabel: string;
  failed: (reason: string) => string;
  submit: () => Promise<void>;
  onCancel: () => void;
  /** The required field, given its error. */
  name: (error: string | undefined) => React.ReactNode;
  children: React.ReactNode;
}) {
  const tj = useTranslations("adminJournals");
  const [busy, setBusy] = useState(false);
  const [missing, setMissing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const root = useRef<HTMLDivElement>(null);
  useEffect(() => root.current?.querySelector("input")?.focus(), []);

  async function run() {
    if (!required.trim()) {
      setMissing(true);
      root.current?.querySelector("input")?.focus();
      return;
    }
    setBusy(true);
    setError(null);
    try {
      await submit();
    } catch (e) {
      setError(failed(reasonOf(e)));
    }
    setBusy(false);
  }

  return (
    <div ref={root} className="@container space-y-5 border-y border-divider py-4">
      <div className={PAIR}>
        {name(missing && !required.trim() ? requiredMessage : undefined)}
        {children}
      </div>
      {error && (
        <p role="alert" className={ERROR_CLASS}>
          {error}
        </p>
      )}
      <div className="flex flex-wrap justify-end gap-2.5">
        <button type="button" className={SECONDARY} disabled={busy} onClick={onCancel}>
          {tj("cancel")}
        </button>
        <button type="button" className={SECONDARY} disabled={busy} onClick={() => void run()}>
          {busy ? <ButtonBusy label={tj("saving")} /> : submitLabel}
        </button>
      </div>
    </div>
  );
}
