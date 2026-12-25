"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ClipboardCheck, EllipsisVertical, ExternalLink, EyeOff, LibraryBig, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { ConfirmDialog, useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import TopbarMenu from "@/components/admin/shell/TopbarMenu";
import { deleteCatalogBook, restoreCatalogBook, hardDeleteCatalogBook } from "../actions";
import { useCopiesDialog, type CopiesBook } from "./copies/CopiesHost";

export default function CatalogAdminActions({
  book,
  reviewHref,
  kohaOwned = false,
}: {
  book: CopiesBook & { slug: string; listed: boolean };
  reviewHref: string | null;
  /**
   * The record comes from Koha: deleting the e-Library's row would only have
   * the next sync create it again, so there is no permanent Delete (the server
   * refuses it too). Unlisting still hides it.
   */
  kohaOwned?: boolean;
}) {
  const t = useTranslations("adminCatalog.list");
  const tu = useTranslations("adminCatalog.ui");
  const toast = useToast();
  const canWrite = useCan("catalog.edit");
  const openCopies = useCopiesDialog();
  const [menu, setMenu] = useState(false);
  const [confirming, setConfirming] = useState<"unlist" | "purge" | null>(null);
  // Kept while the dialog fades, so its text does not change on the way out.
  const [asked, setAsked] = useState<"unlist" | "purge">("unlist");
  const [busy, startTransition] = useTransition();
  const { title } = book;

  function ask(kind: "unlist" | "purge") {
    setMenu(false);
    setAsked(kind);
    setConfirming(kind);
  }

  function run(action: (id: string) => Promise<void>, done: string) {
    startTransition(async () => {
      try {
        await action(book.id);
        toast.success(done);
      } catch {
        toast.error(tu("failed"));
      }
      setConfirming(null);
      setMenu(false);
    });
  }

  const publicPage = `/catalogs/${book.slug}`;

  /* Everything but the public page changes the physical catalog, so a viewer
     with `catalog: read` gets that link alone and no buttons that end in a
     refusal. `catalog`, not `books`: a different row on /admin/roles. */
  if (!canWrite) {
    if (!book.listed) return null;
    return (
      <div className="cat-acts">
        <a href={publicPage} target="_blank" rel="noopener noreferrer" className="adm-act" aria-label={t("menu.viewOf", { title })}>
          <ExternalLink aria-hidden="true" />
        </a>
      </div>
    );
  }

  return (
    <div className="cat-acts">
      <Link href={`/admin/catalogs/edit/${book.id}`} className="adm-act" aria-label={t("menu.edit", { title })}>
        <Pencil aria-hidden="true" />
      </Link>
      <button
        type="button"
        className="adm-act"
        aria-haspopup="dialog"
        aria-label={t("menu.copies", { title })}
        onClick={() => openCopies(book)}
      >
        <LibraryBig aria-hidden="true" />
      </button>
      <TopbarMenu
        open={menu}
        onOpenChange={setMenu}
        label={t("menu.more", { title })}
        buttonClassName="adm-act"
        panelClassName="cat-menu"
        button={<EllipsisVertical aria-hidden="true" />}
      >
        <ul className="adm-pop-list">
          {reviewHref && (
            <li>
              <Link href={reviewHref} className="adm-pop-row">
                <ClipboardCheck className="adm-row-ico" aria-hidden="true" />
                {t("menu.review")}
              </Link>
            </li>
          )}
          {book.listed && (
            <li>
              <a href={publicPage} target="_blank" rel="noopener noreferrer" className="adm-pop-row">
                <ExternalLink className="adm-row-ico" aria-hidden="true" />
                {t("menu.view")}
              </a>
            </li>
          )}
          {book.listed ? (
            <li className="adm-pop-apart">
              <button type="button" className="adm-pop-row" onClick={() => ask("unlist")}>
                <EyeOff className="adm-row-ico" aria-hidden="true" />
                {t("menu.unlist")}
              </button>
            </li>
          ) : (
            <>
              <li>
                <button type="button" className="adm-pop-row" disabled={busy} onClick={() => run(restoreCatalogBook, t("restored"))}>
                  <RotateCcw className="adm-row-ico" aria-hidden="true" />
                  {t("menu.restore")}
                </button>
              </li>
              {kohaOwned ? (
                <li className="adm-pop-apart cat-menu-note">{t("menu.koha")}</li>
              ) : (
                <li className="adm-pop-apart">
                  <button type="button" className="adm-pop-row cat-menu-bad" onClick={() => ask("purge")}>
                    <Trash2 className="adm-row-ico" aria-hidden="true" />
                    {t("menu.delete")}
                  </button>
                </li>
              )}
            </>
          )}
        </ul>
      </TopbarMenu>

      <ConfirmDialog
        open={confirming !== null}
        busy={busy}
        title={t(`${asked}.title`)}
        description={t(`${asked}.body`, { title })}
        confirmLabel={t(`${asked}.confirm`)}
        onCancel={() => setConfirming(null)}
        onConfirm={() =>
          asked === "purge" ? run(hardDeleteCatalogBook, t("purge.done")) : run(deleteCatalogBook, t("unlist.done"))
        }
      />
    </div>
  );
}
