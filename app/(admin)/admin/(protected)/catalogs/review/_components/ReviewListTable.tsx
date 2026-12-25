"use client";
// The review queue's list, with selection for the two bulk actions a
// selection can safely carry: take and give back (docs/CATALOG-REVIEW.md,
// Slice 3). The rows are computed on the server; this component only selects,
// presses and reports.
//
// A bulk press names its queue, and the server refuses any record that is not
// in it, so a selection can never reach across languages. There is no bulk
// verify: verifying means checking the book in hand.

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Copy, EllipsisVertical, Lock, Unlock } from "lucide-react";
import { useToast } from "@/components/admin/kit";
import TopbarMenu from "@/components/admin/shell/TopbarMenu";
import type { ClaimState, ReviewQueue, ReviewStatus } from "@/lib/catalogs/review";
import CatalogBookCell from "../../_components/CatalogBookCell";
import { REVIEW_WORD } from "../../_components/words";
import { bulkCatalogReview } from "../actions";

export type ReviewListRow = {
  id: string;
  href: string;
  title: string;
  author: string | null;
  cover: string | null;
  seed: string;
  category: string | null;
  callNumber: string | null;
  isActive: boolean;
  status: ReviewStatus;
  version: number;
  claim: ClaimState;
  /** Who has it, or why it is blocked. */
  who: string | null;
  /** The first open tasks, in words. */
  needs: string;
  required: string | null;
  duplicate: boolean;
};

type Bulk = "claim" | "release";

export default function ReviewListTable({
  rows,
  queue,
  queueLabel,
  canReview,
  duplicatesHref,
}: {
  rows: ReviewListRow[];
  queue: ReviewQueue;
  queueLabel: string;
  canReview: boolean;
  duplicatesHref: string;
}) {
  const t = useTranslations("adminCatalog.review");
  const toast = useToast();
  const router = useRouter();
  const [selected, setSelected] = useState<Set<string>>(new Set());
  const [pending, startTransition] = useTransition();

  // A refreshed page may no longer hold a row that was selected.
  const chosen = rows.filter((r) => selected.has(r.id));
  const allChosen = chosen.length === rows.length;

  function toggle(id: string) {
    setSelected((s) => {
      const next = new Set(s);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }

  function bulk(action: Bulk, items: ReviewListRow[]) {
    startTransition(async () => {
      const result = await bulkCatalogReview(action, queue, items.map((r) => ({ id: r.id, version: r.version }))).catch(() => null);
      if (!result?.ok) {
        toast.error(t(`error.${result?.error === "disabled" ? "disabled" : "failed"}`));
        return;
      }
      setSelected(new Set());
      const text = t(action === "claim" ? "bulkTaken" : "bulkGivenBack", { done: result.done, refused: result.refused.length });
      if (result.refused.length) toast.warning(text);
      else toast.success(text);
      router.refresh();
    });
  }

  return (
    <div className="cat-list">
      {canReview && chosen.length > 0 && (
        <div className="cat-chosen" role="group" aria-label={t("selection")}>
          <b role="status">{t("selectedCount", { count: chosen.length })}</b>
          <button type="button" className="adm-link" disabled={pending} onClick={() => bulk("claim", chosen)}>
            <Lock aria-hidden="true" />
            {t("takeSelected")}
          </button>
          <button type="button" className="adm-link" disabled={pending} onClick={() => bulk("release", chosen)}>
            <Unlock aria-hidden="true" />
            {t("giveBackSelected")}
          </button>
          <button type="button" className="adm-link" onClick={() => setSelected(new Set())}>
            {t("clearSelection")}
          </button>
        </div>
      )}
      <table className="adm-table cat-table cat-review" data-select={canReview || undefined}>
        <caption className="sr-only">{queueLabel}</caption>
        <thead>
          <tr>
            {canReview && (
              <th scope="col">
                <label className="cat-tick">
                  <input
                    type="checkbox"
                    checked={allChosen}
                    onChange={() => setSelected(allChosen ? new Set() : new Set(rows.map((r) => r.id)))}
                    aria-label={t("selectAll")}
                  />
                </label>
              </th>
            )}
            <th scope="col">{t("colBook")}</th>
            <th scope="col">{t("colCallNumber")}</th>
            <th scope="col">{t("colNeeds")}</th>
            <th scope="col">{t("colStatus")}</th>
            {canReview && (
              <th scope="col">
                <span className="sr-only">{t("colActions")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.id} data-chosen={selected.has(row.id) || undefined}>
              {canReview && (
                <td className="cat-cell-tick">
                  <label className="cat-tick">
                    <input
                      type="checkbox"
                      checked={selected.has(row.id)}
                      onChange={() => toggle(row.id)}
                      aria-label={t("selectRow", { title: row.title })}
                    />
                  </label>
                </td>
              )}
              <td className="cat-cell-book">
                <CatalogBookCell
                  book={{ title: row.title, author: row.author, cover: row.cover, seed: row.seed, category: row.category, listed: row.isActive }}
                />
              </td>
              <td data-label={t("colCallNumber")}>
                {row.callNumber ? <span className="cat-code">{row.callNumber}</span> : <span className="adm-word adm-word--wait">{t("noCallNumber")}</span>}
              </td>
              <td data-label={t("colNeeds")}>
                {row.needs}
                {row.required && <div className="adm-meta adm-word--bad">{row.required}</div>}
              </td>
              <td data-label={t("colStatus")}>
                <div className={`adm-word ${REVIEW_WORD[row.status]}`}>{t(`status.${row.status}`)}</div>
                {row.who && <div className="adm-meta">{row.who}</div>}
              </td>
              {canReview && (
                <td className="cat-cell-acts">
                  <div className="cat-acts">
                    <Link href={row.href} className="adm-btn cat-btn-sm" aria-label={t("reviewTitle", { title: row.title })}>
                      {t("reviewOne")}
                    </Link>
                    <RowMenu row={row} busy={pending} duplicatesHref={duplicatesHref} onPress={(action) => bulk(action, [row])} />
                  </div>
                </td>
              )}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}

function RowMenu({
  row,
  busy,
  duplicatesHref,
  onPress,
}: {
  row: ReviewListRow;
  busy: boolean;
  duplicatesHref: string;
  onPress: (action: Bulk) => void;
}) {
  const t = useTranslations("adminCatalog.review");
  const [open, setOpen] = useState(false);
  const step: Bulk | null = row.status === "needs_review" ? "claim" : row.claim === "mine" ? "release" : null;
  // Nothing to offer: an empty space keeps the buttons of the column in line.
  if (!step && !row.duplicate) return <span className="cat-act-gap" aria-hidden="true" />;
  return (
    <TopbarMenu
      open={open}
      onOpenChange={setOpen}
      label={t("moreFor", { title: row.title })}
      buttonClassName="adm-act"
      panelClassName="cat-menu"
      button={<EllipsisVertical aria-hidden="true" />}
    >
      <ul className="adm-pop-list">
        {step && (
          <li>
            <button
              type="button"
              className="adm-pop-row"
              disabled={busy}
              onClick={() => {
                setOpen(false);
                onPress(step);
              }}
            >
              {step === "claim" ? <Lock className="adm-row-ico" aria-hidden="true" /> : <Unlock className="adm-row-ico" aria-hidden="true" />}
              {step === "claim" ? t("take") : t("release")}
            </button>
          </li>
        )}
        {row.duplicate && (
          <li>
            <Link href={duplicatesHref} className="adm-pop-row">
              <Copy className="adm-row-ico" aria-hidden="true" />
              {t("seeDuplicate")}
            </Link>
          </li>
        )}
      </ul>
    </TopbarMenu>
  );
}
