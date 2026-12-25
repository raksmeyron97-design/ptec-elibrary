"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Ban, Copy, EllipsisVertical, MailCheck, RotateCcw, Trash2, X } from "lucide-react";
import type { ContactMessage } from "@/app/actions/contact-messages";
import TopbarMenu from "@/components/admin/shell/TopbarMenu";
import type { InboxCan } from "./InboxClient";
import type { Inbox } from "./useInbox";

/** The rest of what can be done to the open message, and how its emails went. */
export default function MessageMenu({
  message,
  inbox,
  can,
  onAsk,
}: {
  message: ContactMessage;
  inbox: Inbox;
  can: InboxCan;
  onAsk: (kind: "spam" | "delete") => void;
}) {
  const t = useTranslations("adminInbox");
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<"menu" | "mail">("menu");

  const choose = (action: () => void) => () => {
    setOpen(false);
    action();
  };

  return (
    <TopbarMenu
      open={open}
      onOpenChange={(next) => {
        setOpen(next);
        if (next) setView("menu");
      }}
      label={t("action.more")}
      button={<EllipsisVertical aria-hidden="true" />}
      buttonClassName="adm-act inbox-more"
      panelClassName={view === "mail" ? "inbox-pop inbox-pop--mail" : "inbox-pop"}
      panelLabel={t(view === "mail" ? "delivery.title" : "action.more")}
    >
      {view === "mail" ? (
        <Delivery message={message} inbox={inbox} canRetry={can.update} onClose={() => setOpen(false)} />
      ) : (
        <ul className="adm-pop-list">
          <li>
            <button type="button" className="adm-pop-row" onClick={choose(() => void inbox.copyEmail(message.email))}>
              <Copy className="adm-row-ico" aria-hidden="true" />
              {t("action.copyEmail")}
            </button>
          </li>
          <li>
            <button type="button" className="adm-pop-row" onClick={() => setView("mail")}>
              <MailCheck className="adm-row-ico" aria-hidden="true" />
              {t("delivery.title")}
            </button>
          </li>
          {can.update && message.status !== "spam" && (
            <li>
              <button type="button" className="adm-pop-row" onClick={choose(() => onAsk("spam"))}>
                <Ban className="adm-row-ico" aria-hidden="true" />
                {t("action.spam")}
              </button>
            </li>
          )}
          {can.delete && (
            <li className="adm-pop-apart">
              <button type="button" className="adm-pop-row inbox-danger" onClick={choose(() => onAsk("delete"))}>
                <Trash2 className="adm-row-ico" aria-hidden="true" />
                {t("action.delete")}
              </button>
            </li>
          )}
        </ul>
      )}
    </TopbarMenu>
  );
}

function Delivery({
  message,
  inbox,
  canRetry,
  onClose,
}: {
  message: ContactMessage;
  inbox: Inbox;
  canRetry: boolean;
  onClose: () => void;
}) {
  const t = useTranslations("adminInbox");
  const emails = [
    { kind: "admin_notification", status: message.admin_notification_status },
    { kind: "user_confirmation", status: message.user_confirmation_status },
    { kind: "last_reply", status: message.last_reply_status ?? "not_sent" },
  ] as const;
  const failed = emails.filter((email) => email.status === "failed").length;

  return (
    <>
      <div className="adm-pop-head">
        <h3 className="adm-pop-title">{t("delivery.title")}</h3>
        {/* Focus moves here because the row that was pressed is gone. */}
        <button type="button" className="adm-act" aria-label={t("action.close")} onClick={onClose} autoFocus>
          <X aria-hidden="true" />
        </button>
      </div>
      <dl className="inbox-mail">
        {emails.map(({ kind, status }) => (
          <div key={kind}>
            <dt>{t(`delivery.${kind}`)}</dt>
            <dd data-status={status}>{t(`delivery.state.${status}`)}</dd>
            {canRetry && status === "failed" && (
              <dd>
                <button
                  type="button"
                  className="adm-textbtn"
                  disabled={inbox.busy !== null}
                  aria-label={t("delivery.retryOne", { name: t(`delivery.${kind}`) })}
                  onClick={() => inbox.retry(kind)}
                >
                  <RotateCcw aria-hidden="true" />
                  {t(inbox.busy === kind ? "delivery.retrying" : "delivery.retry")}
                </button>
              </dd>
            )}
          </div>
        ))}
      </dl>
      {message.last_email_error && (
        <p className="inbox-mail-error">{t("delivery.lastError", { error: message.last_email_error })}</p>
      )}
      {canRetry && failed > 1 && (
        <button
          type="button"
          className="adm-pop-more"
          disabled={inbox.busy !== null}
          onClick={() => inbox.retry("all_failed")}
        >
          {t(inbox.busy === "all_failed" ? "delivery.retrying" : "delivery.retryAll")}
        </button>
      )}
    </>
  );
}
