"use client";

import { createContext, useCallback, useContext, useEffect, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ConfirmDialog } from "@/components/admin/kit";
import CatalogDialog from "../CatalogDialog";
import CopiesPanel from "../CopiesPanel";
import { loadCopiesPopup, type CopiesPopupData } from "./load";

export type CopiesBook = {
  id: string;
  title: string;
  author: string | null;
  isbn: string | null;
  callNumber: string | null;
  shelf: string | null;
  kohaId: number | null;
};

const CopiesContext = createContext<(book: CopiesBook) => void>(() => {});

/** Opens the copies popup for one book. */
export const useCopiesDialog = () => useContext(CopiesContext);

/** Holds the list, and the one copies popup that every row opens. */
export default function CopiesHost({ children }: { children: React.ReactNode }) {
  const [book, setBook] = useState<CopiesBook | null>(null);
  const [open, setOpen] = useState(false);
  const show = useCallback((next: CopiesBook) => {
    setBook(next);
    setOpen(true);
  }, []);
  const close = useCallback(() => setOpen(false), []);
  return (
    <CopiesContext.Provider value={show}>
      {children}
      {book && <CopiesDialog key={book.id} book={book} open={open} onClose={close} />}
    </CopiesContext.Provider>
  );
}

function CopiesDialog({ book, open, onClose }: { book: CopiesBook; open: boolean; onClose: () => void }) {
  const t = useTranslations("adminCatalog.copies");
  const tl = useTranslations("adminCatalog.list");
  const tu = useTranslations("adminCatalog.ui");
  const [data, setData] = useState<CopiesPopupData | null>(null);
  const [attempt, setAttempt] = useState(0);
  const [unsaved, setUnsaved] = useState(0);
  const [asking, setAsking] = useState(false);

  // Read each time it opens: the counts may have changed since.
  useEffect(() => {
    if (!open) return;
    let current = true;
    loadCopiesPopup(book.id).then(
      (next) => current && setData(next),
      () => current && setData({ ok: false }),
    );
    return () => {
      current = false;
    };
  }, [open, book.id, attempt]);

  const leave = useCallback(() => {
    setAsking(false);
    setUnsaved(0);
    setData(null);
    onClose();
  }, [onClose]);
  const tryClose = useCallback(() => (unsaved > 0 ? setAsking(true) : leave()), [unsaved, leave]);
  const stay = useCallback(() => setAsking(false), []);

  const none = t("none");
  return (
    <>
      <CatalogDialog
        open={open}
        size="lg"
        title={book.title}
        note={<p className="adm-meta">{book.author ?? tl("noAuthor")}</p>}
        onClose={tryClose}
        foot={
          <>
            <Link href={`/admin/catalogs/edit/${book.id}?tab=copies`} className="adm-link">
              {t("dialog.full")}
            </Link>
            <button type="button" className="adm-btn adm-btn--main" onClick={tryClose}>
              {t("dialog.done")}
            </button>
          </>
        }
      >
        <dl className="cat-facts">
          <Fact label={tl("colCallNumber")} value={book.callNumber ?? none} />
          <Fact label="ISBN" value={book.isbn ?? none} />
          <Fact label={t("dialog.library")} value={(data?.ok && data.copies[0]?.holding_library) || none} />
          <Fact label="Koha" value={book.kohaId === null ? t("dialog.notLinked") : t("dialog.kohaRecord", { n: String(book.kohaId) })} />
        </dl>
        {data === null ? (
          <div role="status" aria-label={tu("loading")} className="cat-wait-lines">
            <span className="skeleton" />
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        ) : data.ok ? (
          <CopiesPanel
            bookId={book.id}
            bookShelfLocation={book.shelf}
            initialCopies={data.copies}
            kohaOwned={data.kohaOwned}
            onPendingChange={setUnsaved}
          />
        ) : (
          <p role="alert" className="cat-hint adm-word--bad">
            {t("dialog.failed")}{" "}
            <button
              type="button"
              className="adm-link"
              onClick={() => {
                setData(null);
                setAttempt((n) => n + 1);
              }}
            >
              {t("dialog.retry")}
            </button>
          </p>
        )}
      </CatalogDialog>
      <ConfirmDialog
        open={asking}
        title={t("dialog.leaveTitle")}
        description={t("dialog.leaveBody")}
        confirmLabel={t("dialog.leave")}
        onCancel={stay}
        onConfirm={leave}
      />
    </>
  );
}

function Fact({ label, value }: { label: string; value: string }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{value}</dd>
    </div>
  );
}
