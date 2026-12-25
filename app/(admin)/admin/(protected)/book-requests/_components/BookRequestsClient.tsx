"use client";

import { useCallback, useMemo, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { BookPlus, SearchX, X } from "lucide-react";
import { adminUpdateBookRequest, adminDeleteBookRequest } from "@/app/actions/book-requests";
import type { BookRequest, BookRequestKind, BookRequestStatus } from "@/app/actions/book-requests";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, EmptyState, PageHeader, PageTabs, SearchField, useToast } from "@/components/admin/kit";
import SearchableSelect from "@/components/ui/search/SearchableSelect";
import RequestList from "./RequestList";
import RequestPanel from "./RequestPanel";

type StatusFilter = BookRequestStatus | "all";
type KindFilter = BookRequestKind | "all";

const FILTERS: StatusFilter[] = ["all", "pending", "approved", "added", "rejected"];
const KINDS: KindFilter[] = ["all", "acquisition", "deposit"];

export default function BookRequestsClient({ requests: initial }: { requests: BookRequest[] }) {
  const t = useTranslations("adminBookRequests");
  const toast = useToast();
  /* `books: read` reaches this queue: what readers have asked for is worth
     reading whether or not you can act on it. Every change is `books: write`,
     checked again in the action, and the note is a change too. */
  const canUpdate = useCan("books.requests.update");
  const canDelete = useCan("books.requests.delete");

  const [requests, setRequests] = useState(initial);
  const [filter, setFilter] = useState<StatusFilter>("all");
  const [kind, setKind] = useState<KindFilter>("all");
  const [query, setQuery] = useState("");
  const [busy, setBusy] = useState<ReadonlySet<string>>(new Set());
  /** Notes typed but not saved, by request, so closing the panel loses nothing. */
  const [drafts, setDrafts] = useState<Record<string, string>>({});
  const [panel, setPanel] = useState<{ req: BookRequest; opener: HTMLElement; open: boolean } | null>(null);
  const [confirmTarget, setConfirmTarget] = useState<BookRequest | null>(null);
  const listRef = useRef<HTMLDivElement>(null);

  const isBusy = (id: string) => busy.has(id);
  const noteOf = (req: BookRequest) => drafts[req.id] ?? req.admin_note ?? "";

  function markBusy(id: string, on: boolean) {
    setBusy((prev) => {
      const next = new Set(prev);
      if (on) next.add(id);
      else next.delete(id);
      return next;
    });
  }

  /** The control just used may be gone (Approve leaves with its status, a row
   *  leaves its tab). Go to the row's note button, or else to the list. */
  const restoreFocus = useCallback((id?: string) => {
    requestAnimationFrame(() => {
      const active = document.activeElement;
      if (active && active !== document.body && !active.closest("[inert]")) return;
      const buttons = listRef.current?.querySelectorAll<HTMLElement>("[data-note-for]") ?? [];
      const own = [...buttons].find((b) => b.dataset.noteFor === id && b.offsetParent);
      (own ?? listRef.current)?.focus({ preventScroll: true });
    });
  }, []);

  const closePanel = useCallback(() => {
    setPanel((p) => p && { ...p, open: false });
    panel?.opener.focus({ preventScroll: true });
    restoreFocus(panel?.req.id);
  }, [panel, restoreFocus]);

  async function save(req: BookRequest, status: BookRequestStatus) {
    const note = noteOf(req).trim();
    markBusy(req.id, true);
    // A lost connection or an expired session rejects instead of answering.
    const res = await adminUpdateBookRequest(req.id, status, note || undefined).catch(() => ({ error: "failed" }));
    markBusy(req.id, false);
    if ("error" in res) {
      toast.error(t("toasts.updateFailed"));
      restoreFocus(req.id);
      return;
    }
    setRequests((prev) => prev.map((r) => (r.id === req.id ? { ...r, status, admin_note: note || null } : r)));
    setDrafts((prev) => {
      const rest = { ...prev };
      delete rest[req.id];
      return rest;
    });
    setPanel((p) => (p?.req.id === req.id ? { ...p, open: false } : p));
    restoreFocus(req.id);
    toast.success(
      status === req.status ? t("toasts.noteSaved") : t("toasts.updated", { status: t(`status.${status}`) }),
    );
  }

  async function remove(req: BookRequest) {
    markBusy(req.id, true);
    const res = await adminDeleteBookRequest(req.id).catch(() => ({ error: "failed" }));
    markBusy(req.id, false);
    if ("error" in res) {
      toast.error(t("toasts.deleteFailed"));
      return;
    }
    setRequests((prev) => prev.filter((r) => r.id !== req.id));
    setConfirmTarget(null);
    restoreFocus();
    toast.success(t("toasts.deleted"));
  }

  const cancelDelete = useCallback(() => {
    setConfirmTarget(null);
    restoreFocus(confirmTarget?.id);
  }, [confirmTarget, restoreFocus]);

  function clearFilters() {
    setFilter("all");
    setKind("all");
    setQuery("");
    restoreFocus();
  }

  const visible = useMemo(() => {
    const q = query.trim().toLowerCase();
    return requests.filter((r) => {
      if (filter !== "all" && r.status !== filter) return false;
      if (kind !== "all" && r.kind !== kind) return false;
      return !q || [r.title, r.author, r.isbn].some((v) => v?.toLowerCase().includes(q));
    });
  }, [requests, filter, kind, query]);

  const countOf = (status: StatusFilter) =>
    status === "all" ? requests.length : requests.filter((r) => r.status === status).length;
  const pending = countOf("pending");
  const panelReq = panel && (requests.find((r) => r.id === panel.req.id) ?? panel.req);

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={
          <>
            {t("description")}
            {pending > 0 && <div className="adm-head-count">{t("pendingBadge", { count: pending })}</div>}
          </>
        }
      />
      <PageTabs
        label={t("tabs")}
        active={filter}
        onSelect={(key) => setFilter(key as StatusFilter)}
        tabs={FILTERS.map((key) => ({ key, label: t(`filters.${key}`), count: countOf(key) }))}
      />

      <div className="adm-tools">
        <SearchField value={query} onChange={setQuery} placeholder={t("search")} />
        <div className="req-kind">
          <SearchableSelect
            name="kind"
            value={kind}
            onChange={(value) => setKind(value as KindFilter)}
            options={KINDS.map((value) => ({ value, label: t(`kinds.${value}`) }))}
            ariaLabel={`${t("kinds.label")}: ${t(`kinds.${kind}`)}`}
            searchLabel={t("kinds.search")}
            searchPlaceholder={t("kinds.search")}
            noResultsText={t("kinds.none")}
            chevron="down"
            placement="bottom"
          />
        </div>
      </div>

      <div ref={listRef} tabIndex={-1} role="region" aria-label={t("title")} className="req-region">
        {visible.length > 0 ? (
          <RequestList
            requests={visible}
            canUpdate={canUpdate}
            canDelete={canDelete}
            isBusy={isBusy}
            onApprove={(req) => save(req, "approved")}
            onOpen={(req, opener) => setPanel({ req, opener, open: true })}
            onDelete={setConfirmTarget}
          />
        ) : requests.length > 0 ? (
          <EmptyState
            icon={<SearchX />}
            title={t("noResults.title")}
            description={t("noResults.description")}
            action={
              <button type="button" className="adm-link" onClick={clearFilters}>
                <X aria-hidden="true" />
                {t("noResults.clear")}
              </button>
            }
          />
        ) : (
          <EmptyState icon={<BookPlus />} title={t("empty.title")} description={t("empty.description")} />
        )}
      </div>
      <div className="adm-meta req-range" aria-live="polite">
        {visible.length > 0 && t("range", { count: visible.length })}
      </div>

      {panel && panelReq && (
        <RequestPanel
          key={panelReq.id}
          req={panelReq}
          open={panel.open}
          opener={panel.opener}
          note={noteOf(panelReq)}
          onNoteChange={(value) => setDrafts((prev) => ({ ...prev, [panelReq.id]: value }))}
          busy={isBusy(panelReq.id)}
          canUpdate={canUpdate}
          canDelete={canDelete}
          onClose={closePanel}
          onSave={(status) => save(panelReq, status)}
          onDelete={() => {
            setPanel({ ...panel, open: false });
            setConfirmTarget(panelReq);
          }}
        />
      )}

      <ConfirmDialog
        open={confirmTarget !== null}
        title={t("deleteDialog.title")}
        description={confirmTarget ? t("deleteDialog.description", { title: confirmTarget.title }) : undefined}
        hint={t("deleteDialog.hint")}
        confirmLabel={t("deleteDialog.confirm")}
        busyLabel={t("deleteDialog.busy")}
        busy={confirmTarget !== null && isBusy(confirmTarget.id)}
        onCancel={cancelDelete}
        onConfirm={() => confirmTarget && remove(confirmTarget)}
      />
    </div>
  );
}
