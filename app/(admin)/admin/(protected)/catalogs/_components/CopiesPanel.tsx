"use client";
// The physical copies of one catalog record. Used by the copies popup of the
// catalog list, the record editor ("Copies" tab) and the add-book flow (step 2).
//
// Saved copies first, then a batch of new ones that the librarian builds and
// saves in one transactional call (saveCopies): every copy is created or none.

import { useEffect, useMemo, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/kit";
import {
  type CopyStatus,
  type GeneratedCopy,
  COPY_STATUS_VALUES,
  DEFAULT_HOLDING_LIBRARY,
  computeCopyStats,
  isKohaSettableStatus,
  normalizeCopyStatus,
} from "@/lib/catalog";
import {
  type CatalogCopy,
  fetchCopiesForBook,
  saveCopies,
  updateCopy,
  updateCopyStatus,
  archiveCopy,
  deleteCopy,
} from "../copy-actions";
import AddCopies from "./copies/AddCopies";
import CopyRow from "./copies/CopyRow";
import EditCopyForm, { type CopyForm } from "./copies/EditCopyForm";
import type { KohaOwned, PendingRow } from "./copies/types";

/** Statuses to choose from. Withdrawn is an action of its own. */
const STATUSES = COPY_STATUS_VALUES.filter((s) => s !== "withdrawn");
const KOHA_STATUSES = STATUSES.filter(isKohaSettableStatus);

let rowSeq = 0;
const clientId = () => `pending-${(rowSeq += 1)}`;

export default function CopiesPanel({
  bookId,
  bookShelfLocation,
  initialCopies,
  kohaOwned,
  onPendingChange,
}: {
  bookId: string;
  bookShelfLocation?: string | null;
  initialCopies: CatalogCopy[];
  kohaOwned?: KohaOwned;
  /** How many new copies are not saved yet, for whoever could close the panel. */
  onPendingChange?: (count: number) => void;
}) {
  const t = useTranslations("adminCatalog.copies");
  const tk = useTranslations("adminCatalog.koha");
  const kohaWrites = !!kohaOwned?.writes;
  // Koha copies choose their shelf from Koha's list; the rows hold its LABEL (what Koha shows).
  const kohaLocations = kohaWrites ? (kohaOwned?.locations ?? []) : null;
  const shelfCode = (v: string | null | undefined) =>
    !kohaLocations ? (v ?? "") : (kohaLocations.find((l) => l.code === v || l.label === v)?.code ?? "");
  const isKohaCopy = (c: CatalogCopy) => !!kohaOwned && c.koha_item_id != null;
  const statusesFor = (c: CatalogCopy) => (isKohaCopy(c) ? KOHA_STATUSES : STATUSES);
  /** On loan, reserved or in repair in Koha: its circulation decides. */
  const lockedFor = (c: CatalogCopy) => isKohaCopy(c) && !isKohaSettableStatus(normalizeCopyStatus(c.status));

  const [copies, setCopies] = useState<CatalogCopy[]>(initialCopies);
  const [showWithdrawn, setShowWithdrawn] = useState(false);
  const [pending, setPending] = useState<PendingRow[]>([]);
  const [editing, setEditing] = useState<{ id: string; form: CopyForm } | null>(null);
  const [asking, setAsking] = useState<{ kind: "archive" | "delete"; id: string } | null>(null);
  const [askedKind, setAskedKind] = useState<"archive" | "delete">("archive");
  const [message, setMessage] = useState<{ bad: boolean; text: string } | null>(null);
  const [busy, startTransition] = useTransition();

  const live = useMemo(() => copies.filter((c) => normalizeCopyStatus(c.status) !== "withdrawn"), [copies]);
  const withdrawnCount = copies.length - live.length;
  const stats = useMemo(() => computeCopyStats(copies), [copies]);
  const nextCopyNumber = useMemo(
    () => Math.max(0, live.length, ...live.map((c) => c.copy_number ?? 0), ...pending.map((p) => p.copy_number)) + 1,
    [live, pending],
  );

  useEffect(() => onPendingChange?.(pending.length), [pending.length, onPendingChange]);

  // New rows are lost if the tab closes.
  useEffect(() => {
    if (pending.length === 0) return;
    const onBeforeUnload = (e: BeforeUnloadEvent) => {
      e.preventDefault();
      e.returnValue = "";
    };
    window.addEventListener("beforeunload", onBeforeUnload);
    return () => window.removeEventListener("beforeunload", onBeforeUnload);
  }, [pending.length]);

  const good = (text: string) => setMessage({ bad: false, text });
  const bad = (text: string) => setMessage({ bad: true, text });

  async function reload() {
    try {
      setCopies(await fetchCopiesForBook(bookId));
    } catch {
      bad(t("toasts.reloadFailed"));
    }
  }

  function blankRow(copyNo: number): PendingRow {
    const last = pending[pending.length - 1];
    const lastSaved = live[live.length - 1];
    return {
      clientId: clientId(),
      copy_number: copyNo,
      barcode: null,
      accession_number: null,
      call_number: null,
      shelf_location: kohaLocations
        ? (last?.shelf_location ?? shelfCode(lastSaved?.shelf_location)) || null
        : (last?.shelf_location ?? lastSaved?.shelf_location ?? bookShelfLocation ?? null),
      holding_library: last?.holding_library ?? lastSaved?.holding_library ?? DEFAULT_HOLDING_LIBRARY,
      status: "available",
      condition: null,
      notes: null,
    };
  }

  function append(rows: PendingRow[]) {
    setPending((prev) => [...prev, ...rows]);
    setMessage(null);
  }

  function saveAll() {
    if (pending.length === 0) return;
    startTransition(async () => {
      const rows: GeneratedCopy[] = pending.map((row) => {
        const { clientId, ...rest } = row;
        void clientId;
        return rest;
      });
      const res = await saveCopies(bookId, rows);
      if (res.success) {
        setPending([]);
        await reload();
        good(t("savedCount", { count: res.added ?? rows.length }));
        return;
      }
      if (res.failed) {
        // Saved to Koha one copy at a time: keep only the copies Koha refused.
        const refused = new Set(res.failed.map((f) => f.barcode));
        setPending((prev) => prev.filter((r) => refused.has(r.barcode ?? null)));
        await reload();
      }
      bad(res.error);
    });
  }

  function startEdit(copy: CatalogCopy) {
    setEditing({
      id: copy.id,
      form: {
        barcode: copy.barcode ?? "",
        accession_number: copy.accession_number ?? "",
        call_number: copy.call_number ?? "",
        shelf_location: isKohaCopy(copy) && kohaLocations ? shelfCode(copy.shelf_location) : (copy.shelf_location ?? ""),
        holding_library: copy.holding_library ?? DEFAULT_HOLDING_LIBRARY,
        status: normalizeCopyStatus(copy.status),
        condition: copy.condition ?? "",
        notes: copy.notes ?? "",
        copy_number: copy.copy_number != null ? String(copy.copy_number) : "",
      },
    });
  }

  function saveEdit() {
    if (!editing) return;
    startTransition(async () => {
      const fd = new FormData();
      for (const [key, value] of Object.entries(editing.form)) fd.set(key, value);
      const res = await updateCopy(editing.id, fd);
      if (!res.success) return bad(res.error);
      setEditing(null);
      await reload();
      good(t("toasts.updated"));
    });
  }

  function changeStatus(id: string, status: CopyStatus) {
    startTransition(async () => {
      const res = await updateCopyStatus(id, status);
      if (!res.success) return bad(res.error);
      await reload();
      good(t("toasts.statusUpdated"));
    });
  }

  function confirmed() {
    if (!asking) return;
    const { kind, id } = asking;
    startTransition(async () => {
      const res = kind === "archive" ? await archiveCopy(id) : await deleteCopy(id);
      setAsking(null);
      if (!res.success) return bad(res.error);
      await reload();
      good(kind === "archive" ? t("toasts.withdrawn") : t("toasts.deleted"));
    });
  }

  const summary = [
    ["total", stats.total],
    ["available", stats.available],
    ["onLoan", stats.onLoan],
    ["reserved", stats.reserved],
    ["referenceOnly", stats.referenceOnly],
    ["unavailable", stats.unavailable],
  ] as const;
  const shown = showWithdrawn ? copies : live;

  return (
    <div className="cat-copies">
      <section aria-label={t("heading")}>
        <div className="cat-part-head">
          <dl className="cat-sums" aria-label={t("summaryAria")}>
            {summary
              .filter(([key, n]) => n > 0 || key === "total")
              .map(([key, n]) => (
                <div key={key}>
                  <dt>{t(`summary.${key}`)}</dt>
                  <dd>{n}</dd>
                </div>
              ))}
          </dl>
          {withdrawnCount > 0 && (
            <button type="button" className="adm-link" aria-pressed={showWithdrawn} onClick={() => setShowWithdrawn(!showWithdrawn)}>
              {showWithdrawn ? t("hideWithdrawn", { count: withdrawnCount }) : t("showWithdrawn", { count: withdrawnCount })}
            </button>
          )}
        </div>

        <div aria-live="polite">
          {message && (
            <p className={`cat-message adm-word ${message.bad ? "adm-word--bad" : "adm-word--ok"}`} role={message.bad ? "alert" : undefined}>
              {message.text}
            </p>
          )}
        </div>

        {shown.length === 0 ? (
          <div className="cat-none">
            <p className="adm-title">{t("noCopies")}</p>
            <p className="adm-meta">{t("emptyBody")}</p>
          </div>
        ) : (
          <ul className="cat-copy-list">
            {shown.map((copy) => (
              <li key={copy.id}>
                {editing?.id === copy.id ? (
                  <EditCopyForm
                    form={editing.form}
                    setForm={(form) => setEditing({ id: copy.id, form })}
                    onSave={saveEdit}
                    onCancel={() => setEditing(null)}
                    busy={busy}
                    statuses={statusesFor(copy)}
                    statusLocked={lockedFor(copy)}
                    shelfLocations={isKohaCopy(copy) ? kohaLocations : null}
                  />
                ) : (
                  <CopyRow
                    copy={copy}
                    statuses={statusesFor(copy)}
                    statusLocked={lockedFor(copy)}
                    canDelete={!isKohaCopy(copy)}
                    busy={busy}
                    onStatus={(status) => changeStatus(copy.id, status)}
                    onEdit={() => startEdit(copy)}
                    onAsk={(kind) => {
                      setAskedKind(kind);
                      setAsking({ kind, id: copy.id });
                    }}
                  />
                )}
              </li>
            ))}
          </ul>
        )}
      </section>

      {kohaOwned && kohaWrites && <p className="cat-hint">{tk("copiesWriteBody", { id: kohaOwned.biblioId })}</p>}
      {/* A record Koha holds gets its copies in Koha (Phase 5). */}
      {kohaOwned && !kohaWrites ? (
        <div className="cat-part">
          <p>{tk("copiesInKohaBody", { id: kohaOwned.biblioId })}</p>
          {kohaOwned.addItemUrl ? (
            <a href={kohaOwned.addItemUrl} target="_blank" rel="noopener noreferrer" className="adm-link">
              <ExternalLink aria-hidden="true" />
              {tk("addItemInKoha")}
            </a>
          ) : (
            <p className="adm-meta">{tk("addItemNoLink", { id: kohaOwned.biblioId })}</p>
          )}
        </div>
      ) : (
        <AddCopies
          pending={pending}
          nextCopyNumber={nextCopyNumber}
          statuses={kohaWrites ? KOHA_STATUSES : STATUSES}
          locations={kohaLocations}
          bookShelfLocation={bookShelfLocation ?? null}
          busy={busy}
          note={kohaWrites ? tk("batchKohaNote") : t("batchNote")}
          onQuickAdd={(n) => append(Array.from({ length: n }, (_, i) => blankRow(nextCopyNumber + i)))}
          onAppend={(rows) => append(rows.map((r) => ({ ...r, clientId: clientId() })))}
          onChange={(id, patch) => setPending((prev) => prev.map((r) => (r.clientId === id ? { ...r, ...patch } : r)))}
          onRemove={(id) => setPending((prev) => prev.filter((r) => r.clientId !== id))}
          onDiscard={() => setPending([])}
          onSave={saveAll}
        />
      )}

      <ConfirmDialog
        open={asking !== null}
        busy={busy}
        title={askedKind === "archive" ? t("withdrawConfirm") : t("deleteConfirm")}
        description={askedKind === "archive" ? t("withdrawBody") : t("deleteBody")}
        confirmLabel={askedKind === "archive" ? t("withdrawAction") : t("deleteAction")}
        onCancel={() => setAsking(null)}
        onConfirm={confirmed}
      />
    </div>
  );
}
