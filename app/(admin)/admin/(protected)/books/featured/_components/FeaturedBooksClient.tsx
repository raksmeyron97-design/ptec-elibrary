"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Eye, Plus, Star } from "lucide-react";

import { ConfirmDialog, EmptyState, useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { useLastTarget, useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import FeaturedShelfRow from "./FeaturedShelfRow";
import {
  reorderFeaturedBooks,
  unfeatureBook,
  type FeaturedBookRow,
  type FeaturedErrorCode,
} from "@/app/actions/featured-books";
import { PUBLIC_FEATURED_RENDER_LIMIT, moveItem, sameOrder } from "@/lib/books/featured";
import { ebooksFilterUrl } from "@/lib/admin/ebooks-url";

/**
 * The Featured shelf, as a work surface.
 *
 * Three decisions worth stating.
 *
 * **Reordering is a draft until it is saved.** Every other list in this panel
 * commits on interaction, but this one publishes a public ordering, and a
 * mis-drop that instantly reshuffles what readers see is not recoverable by
 * pressing the thing again. So the moves are local, the bar appears the moment
 * the order differs from the server's, and nothing reaches /books until
 * "Save order".
 *
 * **Drag is the shortcut, not the mechanism.** Move up / Move down are real
 * buttons that do the identical `moveItem()` call the drop handler does, so a
 * keyboard user is not working a degraded copy of the feature. Focus follows
 * the moved row and a live region says where it landed — without that, a
 * keyboard reorder is silent and the user has to count.
 *
 * **A read-only viewer gets the shelf and none of the machinery.** `useCan`
 * asks the same registry the Server Action enforces; the drag handle, the move
 * buttons, the `draggable` attribute and the unfeature control are all absent
 * together, because leaving the row draggable while hiding the arrows is a
 * control that only looks gone.
 */
export default function FeaturedBooksClient({ rows }: { rows: FeaturedBookRow[] }) {
  const t = useTranslations("adminEbooks.featured");
  const toast = useToast();
  const router = useRouter();
  const canCurate = useCan("books.feature");

  const serverOrder = rows.map((r) => r.id);
  const byId = new Map(rows.map((r) => [r.id, r]));

  const [order, setOrder] = useState<string[]>(serverOrder);
  const [saving, startSaving] = useTransition();
  const [busyId, setBusyId] = useState<string | null>(null);
  const [dragId, setDragId] = useState<string | null>(null);
  const [unfeatureTarget, setUnfeatureTarget] = useState<FeaturedBookRow | null>(null);
  const [announcement, setAnnouncement] = useState("");
  const focusAfterMove = useRef<{ id: string; delta: -1 | 1 } | null>(null);
  const shownTarget = useLastTarget(unfeatureTarget);
  useReturnFocus(unfeatureTarget !== null);

  // The server is the source of truth for the shelf. A refresh (our own after
  // a save, or somebody else's change arriving on a navigation) replaces the
  // draft rather than being merged into it — merging is how a stale local
  // order silently outlives the list it was made against.
  //
  // Adjusted during render rather than in an effect (React's documented
  // "resetting state when a prop changes" shape): an effect would paint the
  // stale order for one frame first, which on a shelf that has just been
  // saved reads as the save not having taken.
  const [lastServerOrder, setLastServerOrder] = useState(serverOrder);
  if (!sameOrder(lastServerOrder, serverOrder)) {
    setLastServerOrder(serverOrder);
    setOrder(serverOrder);
  }

  // Focus has to follow the row, or a keyboard user presses "Move up" and the
  // button under their finger now belongs to a different book.
  useEffect(() => {
    const moved = focusAfterMove.current;
    if (!moved) return;
    focusAfterMove.current = null;
    // The same button, or its neighbour when the row reached an end.
    const button = (way: string) => document.querySelector<HTMLButtonElement>(`#feature-${way}-${moved.id}:not(:disabled)`);
    const [same, other] = moved.delta < 0 ? ["up", "down"] : ["down", "up"];
    (button(same) ?? button(other))?.focus();
  }, [order]);

  const dirty = !sameOrder(order, serverOrder);

  function describeError(code: FeaturedErrorCode, detail?: string): string {
    // `stale_order` is the one a librarian must actually understand: somebody
    // else changed the shelf, so their draft is about to move a book they
    // never looked at.
    const known = ["stale_order", "forbidden", "rate_limited", "not_featured", "migration_missing"];
    return known.includes(code) ? t(`errors.${code}`) : (detail ?? t("errors.failed"));
  }

  function move(id: string, delta: -1 | 1) {
    const from = order.indexOf(id);
    const to = from + delta;
    if (from < 0 || to < 0 || to >= order.length) return;
    focusAfterMove.current = { id, delta };
    setOrder((prev) => moveItem(prev, from, to));
    setAnnouncement(
      t("announce.moved", {
        title: byId.get(id)?.title ?? "",
        position: to + 1,
        total: order.length,
      }),
    );
  }

  function dropOn(targetId: string) {
    if (!dragId || dragId === targetId) return;
    const from = order.indexOf(dragId);
    const to = order.indexOf(targetId);
    setOrder((prev) => moveItem(prev, from, to));
    setAnnouncement(
      t("announce.moved", {
        title: byId.get(dragId)?.title ?? "",
        position: to + 1,
        total: order.length,
      }),
    );
    setDragId(null);
  }

  function saveOrder() {
    startSaving(async () => {
      const res = await reorderFeaturedBooks(order);
      if (!res.success) {
        toast.error(describeError(res.code, res.detail));
        // A stale draft must not survive the refusal: pull the real shelf back
        // so the next attempt is made against what is actually there.
        if (res.code === "stale_order") router.refresh();
        return;
      }
      toast.success(t("toasts.orderSaved"));
      router.refresh();
    });
  }

  function confirmUnfeature() {
    if (!unfeatureTarget) return;
    const target = unfeatureTarget;
    setBusyId(target.id);
    startSaving(async () => {
      const res = await unfeatureBook(target.id);
      setBusyId(null);
      setUnfeatureTarget(null);
      if (!res.success) {
        toast.error(describeError(res.code, res.detail));
        return;
      }
      toast.success(t("toasts.removed", { title: target.title }));
      router.refresh();
    });
  }

  if (rows.length === 0) {
    return (
      <EmptyState
        icon={<Star />}
        title={t("empty.title")}
        description={t("empty.description")}
        action={
          canCurate ? (
            <Link href={ebooksFilterUrl({ status: "published", verification: "verified" })} className="adm-btn adm-btn--main">
              <Plus aria-hidden="true" />
              {t("empty.action")}
            </Link>
          ) : undefined
        }
      />
    );
  }

  const shelf = order.flatMap((id) => byId.get(id) ?? []);

  return (
    <>
      <div className="ebk-line">
        <p>{t("placement", { count: rows.length })}</p>
        <Link href="/books" target="_blank" className="adm-link">
          <Eye aria-hidden="true" />
          {t("viewPublic")}
        </Link>
      </div>

      {/* Any number of books may be featured, but /books shows a limited
          number of them, and the librarian has to know which. */}
      {rows.length > PUBLIC_FEATURED_RENDER_LIMIT && (
        <p className="ebk-line ebk-warn">{t("overRenderLimit", { shown: PUBLIC_FEATURED_RENDER_LIMIT, total: rows.length })}</p>
      )}

      <section aria-labelledby="ebk-shelf-title" className="ebk-readers">
        <h2 id="ebk-shelf-title">{t("asReaders")}</h2>
        <ol className="ebk-shelf" tabIndex={0} aria-labelledby="ebk-shelf-title">
          {shelf.slice(0, PUBLIC_FEATURED_RENDER_LIMIT).map((book, index) => (
            <li key={book.id}>
              <EbookCover coverUrl={book.coverUrl} title={book.title} size="shelf" />
              <span aria-hidden="true">{index + 1}</span>
            </li>
          ))}
        </ol>
      </section>

      <ol className="ebk-order">
        {shelf.map((book, index) => (
          <FeaturedShelfRow
            key={book.id}
            book={book}
            index={index}
            total={shelf.length}
            canCurate={canCurate}
            saving={saving}
            isBusy={busyId === book.id}
            isDragging={dragId === book.id}
            onMove={move}
            onDragStart={setDragId}
            onDragEnd={() => setDragId(null)}
            onDrop={dropOn}
            onRemove={setUnfeatureTarget}
          />
        ))}
      </ol>

      {/* A move made from the keyboard has nothing to see on a screen reader. */}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>

      {canCurate && dirty && (
        <div className="adm-bar ebk-save">
          <p role="status">{t("unsaved")}</p>
          <button type="button" className="adm-btn" onClick={() => setOrder(serverOrder)} disabled={saving}>
            {t("discard")}
          </button>
          <button type="button" className="adm-btn adm-btn--main" onClick={saveOrder} disabled={saving}>
            {saving ? t("saving") : t("saveOrder")}
          </button>
        </div>
      )}

      <ConfirmDialog
        open={unfeatureTarget !== null}
        title={t("removeDialog.title")}
        description={t("removeDialog.description", { title: shownTarget?.title ?? "" })}
        hint={t("removeDialog.hint")}
        tone="brand"
        confirmLabel={t("removeDialog.confirm")}
        busyLabel={t("removeDialog.busy")}
        busy={saving}
        onCancel={() => setUnfeatureTarget(null)}
        onConfirm={confirmUnfeature}
      />
    </>
  );
}
