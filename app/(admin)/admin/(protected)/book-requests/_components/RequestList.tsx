"use client";

import { useLocale, useTranslations } from "next-intl";
import { Check, ExternalLink, MessageSquareText, Trash2 } from "lucide-react";
import type { BookRequest, BookRequestStatus } from "@/app/actions/book-requests";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";

const STATUS_CLASS: Record<BookRequestStatus, string> = {
  pending: "adm-word--wait",
  approved: "adm-word--go",
  added: "adm-word--plain",
  rejected: "req-word--off",
};

export function StatusWord({ status }: { status: BookRequestStatus }) {
  const t = useTranslations("adminBookRequests.status");
  return <span className={`adm-word req-word ${STATUS_CLASS[status]}`}>{t(status)}</span>;
}

/** Deposits share the queue but need the opposite work (collect a file the
 *  author has, not find a book), so their word stands out. */
export function KindWord({ kind }: { kind: BookRequest["kind"] }) {
  const t = useTranslations("adminBookRequests.kind");
  return <span className={kind === "deposit" ? "req-deposit" : undefined}>{t(kind)}</span>;
}

export function RequestDate({ iso }: { iso: string }) {
  const locale = useLocale();
  return (
    <time dateTime={iso} className="req-date">
      {locale === "km"
        ? dateTimeFormat("km", { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso))
        : ENGLISH_DATE.format(new Date(iso))}
    </time>
  );
}

// Day first, as everywhere on this page before; the dashboard's is month first.
const ENGLISH_DATE = new Intl.DateTimeFormat("en-GB", {
  day: "numeric",
  month: "short",
  year: "numeric",
  timeZone: "Asia/Phnom_Penh",
});

export function SourceLink({ href }: { href: string }) {
  const t = useTranslations("adminBookRequests");
  return (
    <a href={href} target="_blank" rel="noopener noreferrer nofollow" className="adm-link req-source">
      <ExternalLink aria-hidden="true" />
      {t("sourceLink")}
    </a>
  );
}

type RowActions = {
  canUpdate: boolean;
  canDelete: boolean;
  isBusy: (id: string) => boolean;
  onApprove: (req: BookRequest) => void;
  onOpen: (req: BookRequest, opener: HTMLElement) => void;
  onDelete: (req: BookRequest) => void;
};

function Summary({ req, onOpen }: { req: BookRequest; onOpen: RowActions["onOpen"] }) {
  const t = useTranslations("adminBookRequests");
  return (
    <>
      <button
        type="button"
        className="adm-title req-title"
        aria-haspopup="dialog"
        onClick={(e) => onOpen(req, e.currentTarget)}
      >
        {req.title}
      </button>
      {req.author && <div className="adm-meta req-author">{t("by", { author: req.author })}</div>}
      <div className="adm-meta req-facts">
        <KindWord kind={req.kind} />
        {req.isbn && <span>{t("isbn", { isbn: req.isbn })}</span>}
      </div>
      {req.source_url && <SourceLink href={req.source_url} />}
    </>
  );
}

function Actions({ req, canUpdate, canDelete, isBusy, onApprove, onOpen, onDelete }: RowActions & { req: BookRequest }) {
  const t = useTranslations("adminBookRequests.actions");
  const busy = isBusy(req.id);
  return (
    <div className="req-actions">
      {canUpdate && req.status === "pending" && (
        <button
          type="button"
          className="adm-link req-approve"
          aria-label={t("approveNamed", { title: req.title })}
          disabled={busy}
          onClick={() => onApprove(req)}
        >
          <Check aria-hidden="true" />
          {t("approve")}
        </button>
      )}
      <button
        type="button"
        className="adm-act"
        data-note-for={req.id}
        aria-haspopup="dialog"
        aria-label={t("detailsNamed", { title: req.title })}
        title={t("details")}
        onClick={(e) => onOpen(req, e.currentTarget)}
      >
        <MessageSquareText aria-hidden="true" />
      </button>
      {canDelete && (
        <button
          type="button"
          className="adm-act adm-act--danger"
          aria-label={t("deleteNamed", { title: req.title })}
          title={t("delete")}
          disabled={busy}
          onClick={() => onDelete(req)}
        >
          <Trash2 aria-hidden="true" />
        </button>
      )}
    </div>
  );
}

/** A table where there is room for one, stacked blocks where there is not.
 *  Both are drawn; app/admin-requests.css shows the one that fits. */
export default function RequestList({ requests, ...actions }: RowActions & { requests: BookRequest[] }) {
  const t = useTranslations("adminBookRequests");
  return (
    <div className="req-list">
      <table className="adm-table req-table">
        <caption className="sr-only">{t("title")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("table.request")}</th>
            <th scope="col">{t("table.reason")}</th>
            <th scope="col">{t("table.requested")}</th>
            <th scope="col">{t("table.status")}</th>
            <th scope="col">
              <span className="sr-only">{t("table.actions")}</span>
            </th>
          </tr>
        </thead>
        <tbody>
          {requests.map((req) => (
            <tr key={req.id} aria-busy={actions.isBusy(req.id) || undefined}>
              <td>
                <Summary req={req} onOpen={actions.onOpen} />
              </td>
              <td>
                <div className={req.reason ? "req-reason" : "req-reason req-reason--none"}>
                  {req.reason || t("noReason")}
                </div>
              </td>
              <td>
                <RequestDate iso={req.created_at} />
              </td>
              <td>
                <StatusWord status={req.status} />
              </td>
              <td>
                <Actions req={req} {...actions} />
              </td>
            </tr>
          ))}
        </tbody>
      </table>

      <ul className="req-blocks">
        {requests.map((req) => (
          <li key={req.id} aria-busy={actions.isBusy(req.id) || undefined}>
            <div className="req-block-top">
              <StatusWord status={req.status} />
              <RequestDate iso={req.created_at} />
            </div>
            <Summary req={req} onOpen={actions.onOpen} />
            {req.reason && <div className="req-reason">{req.reason}</div>}
            <Actions req={req} {...actions} />
          </li>
        ))}
      </ul>
    </div>
  );
}
