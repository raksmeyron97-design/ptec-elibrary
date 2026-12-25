"use client";

import { useCallback, useEffect, useId, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { Building2, Pencil, Tag, Trash2, X } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import {
  addCategory,
  addDepartment,
  deleteCategory,
  deleteDepartment,
  updateCategory,
  updateDepartment,
} from "@/app/(admin)/admin/(protected)/books/actions";
import { ConfirmDialog } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_QUIET, ButtonBusy, INPUT_CLASS } from "@/components/admin/kit/form";
import { usePresence } from "@/components/admin/shell/usePresence";

type Term = { id: string; name: string };

const KINDS = {
  categories: { icon: Tag, add: addCategory, rename: updateCategory, remove: deleteCategory },
  departments: { icon: Building2, add: addDepartment, rename: updateDepartment, remove: deleteDepartment },
} as const;

/**
 * Add, rename and delete the categories or departments of the collection, in a
 * window over the form that needs one. Every change is announced with a
 * `ptec:<kind>-changed` event, which the open form listens to.
 */
export default function ManageTaxonomyModal({ kind }: { kind: keyof typeof KINDS }) {
  const t = useTranslations(`adminEbooks.manage.${kind}` as "adminEbooks.manage.categories");
  const tm = useTranslations("adminEbooks.manage");
  const { icon: Icon, add, rename, remove } = KINDS[kind];
  const uid = useId();
  const openerRef = useRef<HTMLButtonElement>(null);
  const boxRef = useRef<HTMLDivElement>(null);

  const [open, setOpen] = useState(false);
  const { mounted, state } = usePresence(open);
  const [terms, setTerms] = useState<Term[] | null>(null);
  const [error, setError] = useState<string | null>(null);
  const [busy, setBusy] = useState<null | "add" | "rename" | "delete">(null);
  const [newName, setNewName] = useState("");
  const [editing, setEditing] = useState<Term | null>(null);
  const [deleteTarget, setDeleteTarget] = useState<Term | null>(null);

  const load = useCallback(async () => {
    const { data, error: failed } = await createClient()
      .from(kind)
      .select("id, name")
      .order("name", { ascending: true });
    if (failed) setError(t("loadFailed"));
    setTerms(data ?? []);
  }, [kind, t]);

  function show() {
    setError(null);
    setEditing(null);
    setOpen(true);
    void load();
  }

  const close = useCallback(() => {
    setOpen(false);
    openerRef.current?.focus();
  }, []);

  useEffect(() => {
    // The delete question opens over this window and has the keyboard then.
    if (!open || deleteTarget) return;
    boxRef.current?.querySelector<HTMLElement>("input")?.focus();
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") return close();
      if (e.key !== "Tab") return;
      const stops = boxRef.current?.querySelectorAll<HTMLElement>("button:not([disabled]), input:not([disabled])");
      if (!stops?.length) return;
      const [first, last] = [stops[0], stops[stops.length - 1]];
      if (e.shiftKey ? document.activeElement === first : document.activeElement === last) {
        e.preventDefault();
        (e.shiftKey ? last : first).focus();
      }
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, deleteTarget, close]);

  async function change(what: "add" | "rename" | "delete", run: () => Promise<{ error?: string }>, after: () => void) {
    setBusy(what);
    setError(null);
    try {
      const res = await run();
      if (res.error) throw new Error(res.error);
      after();
      await load();
      window.dispatchEvent(new CustomEvent(`ptec:${kind}-changed`));
    } catch (err) {
      setError(err instanceof Error ? err.message : tm("failed"));
    } finally {
      setBusy(null);
    }
  }

  return (
    <>
      <button ref={openerRef} type="button" aria-haspopup="dialog" onClick={show} className="adm-link">
        <Icon aria-hidden="true" />
        {t("title")}
      </button>

      {mounted && (
        <div
          className="adm-dialog"
          data-state={state}
          inert={!open}
          onClick={(e) => e.target === e.currentTarget && close()}
        >
          <div
            ref={boxRef}
            role="dialog"
            aria-modal="true"
            aria-labelledby={`${uid}-title`}
            className="adm-dialog-box px-6 pb-3 pt-4"
          >
            <div className="flex items-center justify-between gap-4">
              <h2 id={`${uid}-title`} className="af-h">{t("title")}</h2>
              <button type="button" onClick={close} className="adm-act -me-2" aria-label={tm("close")}>
                <X aria-hidden="true" />
              </button>
            </div>

            <form
              className="mt-3 flex gap-3"
              onSubmit={(e) => {
                e.preventDefault();
                const name = newName.trim();
                if (name) void change("add", () => add(name), () => setNewName(""));
              }}
            >
              <input
                value={newName}
                onChange={(e) => setNewName(e.target.value)}
                aria-label={t("newName")}
                placeholder={t("newName")}
                disabled={busy !== null}
                className={INPUT_CLASS}
              />
              <button type="submit" disabled={!newName.trim() || busy !== null} className={BTN_PRIMARY}>
                {busy === "add" ? <ButtonBusy label={tm("add")} /> : tm("add")}
              </button>
            </form>

            {error && <p role="alert" className="af-note af-note--bad mt-4">{error}</p>}

            {terms === null ? (
              <p role="status" className="adm-meta my-6"><ButtonBusy label={tm("loading")} /></p>
            ) : terms.length === 0 ? (
              <p className="adm-meta my-6">{t("empty")}</p>
            ) : (
              <ul className="mt-3">
                {terms.map((term) => (
                  <li key={term.id} className="border-t border-divider py-1.5">
                    {editing?.id === term.id ? (
                      <form
                        className="py-1.5"
                        onSubmit={(e) => {
                          e.preventDefault();
                          const name = editing.name.trim();
                          if (name) void change("rename", () => rename(term.id, name), () => setEditing(null));
                        }}
                      >
                        <div className="flex items-center gap-2">
                          <input
                            value={editing.name}
                            onChange={(e) => setEditing({ id: term.id, name: e.target.value })}
                            aria-label={tm("rename", { name: term.name })}
                            aria-describedby={kind === "categories" ? `${uid}-note` : undefined}
                            disabled={busy !== null}
                            autoFocus
                            className={INPUT_CLASS}
                          />
                          <button type="submit" disabled={busy !== null || !editing.name.trim()} className={BTN_PRIMARY}>
                            {tm("save")}
                          </button>
                          <button type="button" onClick={() => setEditing(null)} disabled={busy !== null} className={BTN_QUIET}>
                            {tm("cancel")}
                          </button>
                        </div>
                        {/* A category's address is made from its name; the old
                            one is redirected (migration 0170). */}
                        {kind === "categories" && (
                          <p id={`${uid}-note`} className="af-hint">{tm("renameChangesUrl")}</p>
                        )}
                      </form>
                    ) : (
                      <div className="flex items-center gap-1">
                        <span className="min-w-0 flex-1 text-[16px] text-text-heading">{term.name}</span>
                        <button
                          type="button"
                          onClick={() => setEditing(term)}
                          className="adm-act"
                          aria-label={tm("rename", { name: term.name })}
                        >
                          <Pencil aria-hidden="true" />
                        </button>
                        <button
                          type="button"
                          onClick={() => setDeleteTarget(term)}
                          className="adm-act adm-act--danger"
                          aria-label={tm("delete", { name: term.name })}
                        >
                          <Trash2 aria-hidden="true" />
                        </button>
                      </div>
                    )}
                  </li>
                ))}
              </ul>
            )}
          </div>
        </div>
      )}

      <ConfirmDialog
        open={deleteTarget !== null}
        title={t("deleteTitle")}
        description={deleteTarget ? tm("deleteBody", { name: deleteTarget.name }) : undefined}
        confirmLabel={tm("deleteConfirm")}
        busyLabel={tm("deleting")}
        busy={busy === "delete"}
        onCancel={() => setDeleteTarget(null)}
        onConfirm={() => {
          if (!deleteTarget) return;
          void change("delete", () => remove(deleteTarget.id), () => {}).finally(() => setDeleteTarget(null));
        }}
      />
    </>
  );
}
