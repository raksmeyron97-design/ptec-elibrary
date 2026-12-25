"use client";

import { useState } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Pencil, Plus, Trash2 } from "lucide-react";

import { deletePublicationAffiliation, upsertPublicationAffiliation } from "@/app/actions/publications";
import Popup from "@/components/admin/content/Popup";
import { ConfirmDialog, EmptyState, PageHeader, SearchField, useToast } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy, Field } from "@/components/admin/kit/form";
import type { PublicationAffiliation } from "@/lib/publications";

const FORM_ID = "institution-form";
const EMPTY = { id: undefined as string | undefined, name: "", name_km: "", city: "", country: "" };
const FIELDS = ["name", "name_km", "city", "country"] as const;

/** The institutions an author's credit can point at: a list, and one small form in a popup. */
export default function AffiliationsPanel({ affiliations, tabs }: { affiliations: PublicationAffiliation[]; tabs: React.ReactNode }) {
  const t = useTranslations("adminArticles");
  const ti = useTranslations("adminArticles.institutions");
  const router = useRouter();
  const toast = useToast();
  const [query, setQuery] = useState("");
  const [form, setForm] = useState(EMPTY);
  const [formOpen, setFormOpen] = useState(false);
  const [deleting, setDeleting] = useState<PublicationAffiliation | null>(null);
  const [deleteOpen, setDeleteOpen] = useState(false);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState("");
  const [nameMissing, setNameMissing] = useState(false);

  const term = query.trim().toLowerCase();
  const shown = affiliations.filter((a) => !term || [a.name, a.name_km, a.city, a.country].filter(Boolean).join(" ").toLowerCase().includes(term));

  function edit(next: typeof EMPTY) {
    setForm(next);
    setError("");
    setNameMissing(false);
    setFormOpen(true);
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (busy) return;
    if (!form.name.trim()) {
      setNameMissing(true);
      return;
    }
    setError("");
    setBusy(true);
    const { error: failed } = await upsertPublicationAffiliation(form);
    setBusy(false);
    if (failed) {
      setError(failed);
      return;
    }
    toast.success(form.id ? ti("updated") : ti("added"));
    setFormOpen(false);
    router.refresh();
  }

  async function confirmDelete() {
    if (!deleting || busy) return;
    setBusy(true);
    const result = await deletePublicationAffiliation(deleting.id);
    setBusy(false);
    setDeleteOpen(false);
    if (!result.success) {
      toast.error(result.error ?? ti("deleteFailed"));
      return;
    }
    toast.success(ti("deleted", { name: deleting.name }));
    router.refresh();
  }

  return (
    <>
      <PageHeader
        title={t("title")}
        description={ti("subtitle")}
        actions={
          <button type="button" className="ct-add" onClick={() => edit(EMPTY)}>
            <Plus aria-hidden="true" /> {ti("new")}
          </button>
        }
      />
      {tabs}

      <div className="adm-tools ct-tools">
        <SearchField value={query} onChange={setQuery} placeholder={ti("search")} />
      </div>
      <div className="ct-count">
        <span role="status">{ti("found", { count: shown.length })}</span>
      </div>

      {shown.length === 0 ? (
        <EmptyState title={affiliations.length === 0 ? ti("empty") : ti("noMatches")} />
      ) : (
        <div className="ct-list">
          <table className="adm-table ct-table">
            <caption className="sr-only">{t("tabInstitutions")}</caption>
            <thead>
              <tr>
                <th scope="col">{ti("name")}</th>
                <th scope="col" style={{ width: 200 }}>{ti("city")}</th>
                <th scope="col" style={{ width: 200 }}>{ti("country")}</th>
                <th scope="col" style={{ width: 96 }}>
                  <span className="sr-only">{ti("actions")}</span>
                </th>
              </tr>
            </thead>
            <tbody>
              {shown.map((a) => (
                <tr key={a.id}>
                  <td className="ct-c-main">
                    <button
                      type="button"
                      className="adm-title text-start"
                      dir="auto"
                      onClick={() => edit({ id: a.id, name: a.name, name_km: a.name_km ?? "", city: a.city ?? "", country: a.country ?? "" })}
                    >
                      {a.name}
                    </button>
                    {a.name_km && (
                      <div lang="km" className="ct-soft">
                        {a.name_km}
                      </div>
                    )}
                  </td>
                  <td className="ct-c-line ct-soft">{a.city}</td>
                  <td className="ct-c-line ct-soft">{a.country}</td>
                  <td className="ct-c-acts">
                    <div className="ct-acts">
                      <button
                        type="button"
                        className="adm-act"
                        aria-label={ti("editNamed", { name: a.name })}
                        title={ti("editTitle")}
                        onClick={() => edit({ id: a.id, name: a.name, name_km: a.name_km ?? "", city: a.city ?? "", country: a.country ?? "" })}
                      >
                        <Pencil aria-hidden="true" />
                      </button>
                      <button
                        type="button"
                        className="adm-act"
                        aria-label={ti("deleteNamed", { name: a.name })}
                        title={t("delete")}
                        onClick={() => {
                          setDeleting(a);
                          setDeleteOpen(true);
                        }}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                    </div>
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      )}

      <Popup
        open={formOpen}
        onClose={() => setFormOpen(false)}
        title={form.id ? ti("editTitle") : ti("new")}
        size="s"
        busy={busy}
        foot={
          <>
            <button type="button" className={BTN_QUIET} disabled={busy} onClick={() => setFormOpen(false)}>
              {ti("cancel")}
            </button>
            <button type="submit" form={FORM_ID} className={BTN_PRIMARY} disabled={busy}>
              {busy ? <ButtonBusy label={ti("saving")} /> : ti("save")}
            </button>
          </>
        }
      >
        <form id={FORM_ID} className="grid gap-5" noValidate onSubmit={save}>
          {error && (
            <p role="alert" className="ct-red">
              {error}
            </p>
          )}
          {FIELDS.map((key) => (
            <Field
              key={key}
              label={ti(key)}
              htmlFor={`institution-${key}`}
              required={key === "name"}
              error={key === "name" && nameMissing ? ti("nameNeeded") : undefined}
            >
              {(p) => (
                <input
                  {...p}
                  lang={key === "name_km" ? "km" : undefined}
                  data-autofocus={key === "name" || undefined}
                  value={form[key]}
                  onChange={(e) => {
                    setForm({ ...form, [key]: e.target.value });
                    if (key === "name") setNameMissing(false);
                  }}
                />
              )}
            </Field>
          ))}
        </form>
      </Popup>

      <ConfirmDialog
        open={deleteOpen}
        tone="danger"
        title={ti("deleteNamed", { name: deleting?.name ?? "" })}
        description={ti("deleteBody")}
        confirmLabel={t("delete")}
        busyLabel={t("deleting")}
        cancelLabel={ti("cancel")}
        busy={busy}
        onCancel={() => setDeleteOpen(false)}
        onConfirm={confirmDelete}
      />
    </>
  );
}
