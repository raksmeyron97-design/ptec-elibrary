"use client";

import { useLocale, useTranslations } from "next-intl";
import { ArrowLeft, CheckCircle2, ChevronDown, ChevronUp, Mail, MailOpen, RotateCcw } from "lucide-react";
import type { ContactDetail, ContactPriority, ContactStatus } from "@/app/actions/contact-messages";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { initials, STATUSES } from "./inbox-data";
import Composer from "./Composer";
import Conversation from "./Conversation";
import InboxSelect from "./InboxSelect";
import MessageMenu from "./MessageMenu";
import type { InboxCan } from "./InboxClient";
import type { Inbox } from "./useInbox";

const PRIORITIES: ContactPriority[] = ["low", "normal", "high"];

/** The open message: who wrote, where it stands, the conversation, the reply. */
export default function MessageDetail({
  detail,
  inbox,
  can,
  onBack,
  onStep,
  onAsk,
}: {
  detail: ContactDetail;
  inbox: Inbox;
  can: InboxCan;
  onBack: () => void;
  onStep: (direction: 1 | -1) => void;
  onAsk: (kind: "spam" | "delete") => void;
}) {
  const t = useTranslations("adminInbox");
  const nf = numberFormat(useLocale());
  const { message } = detail;
  const { id, status, priority } = message;
  const mark = (next: ContactStatus) => () => void inbox.setStatus(id, next);

  return (
    <>
      <header className="inbox-head">
        <div className="inbox-bar">
          <button type="button" className="adm-link inbox-back" onClick={onBack}>
            <ArrowLeft aria-hidden="true" />
            {t("action.back")}
          </button>
          <div className="inbox-step">
            {inbox.position !== null && (
              <span>{t("list.position", { at: nf.format(inbox.position), total: nf.format(inbox.list.total) })}</span>
            )}
            <button
              type="button"
              className="adm-act"
              aria-label={t("action.previous")}
              title={t("action.previous")}
              disabled={!inbox.hasPrev}
              onClick={() => onStep(-1)}
            >
              <ChevronUp aria-hidden="true" />
            </button>
            <button
              type="button"
              className="adm-act"
              aria-label={t("action.next")}
              title={t("action.next")}
              disabled={!inbox.hasNext}
              onClick={() => onStep(1)}
            >
              <ChevronDown aria-hidden="true" />
            </button>
          </div>
          <div className="inbox-acts">
            {can.update && (
              <>
                {status === "closed" ? (
                  <Act label={t("action.reopen")} onClick={mark("read")}><RotateCcw aria-hidden="true" /></Act>
                ) : (
                  <Act label={t("action.closeConversation")} onClick={mark("closed")}><CheckCircle2 aria-hidden="true" /></Act>
                )}
                {status === "new" ? (
                  <Act label={t("action.markRead")} onClick={mark("read")}><MailOpen aria-hidden="true" /></Act>
                ) : (
                  <Act label={t("action.markUnread")} onClick={mark("new")}><Mail aria-hidden="true" /></Act>
                )}
              </>
            )}
            <MessageMenu message={message} inbox={inbox} can={can} onAsk={onAsk} />
          </div>
        </div>

        <span className="inbox-face inbox-face--big" data-tone={message.category} aria-hidden="true">
          {initials(message.name)}
        </span>
        <div className="inbox-who">
          {/* Takes focus when the message opens as its own screen on a phone. */}
          <h2 tabIndex={-1}>{message.subject}</h2>
          <p>
            <b>{message.name}</b>
            <a href={`mailto:${message.email}`}>{message.email}</a>
            {message.phone && <span>{message.phone}</span>}
          </p>
        </div>
      </header>

      {/* A viewer who may only read still sees where the message stands, as
          words: a disabled dropdown would look broken. */}
      <dl className="inbox-facts">
        <div>
          <dt>{t("field.status")}</dt>
          <dd>
            {can.update ? (
              <InboxSelect
                name="message-status"
                label={t("field.status")}
                value={status}
                options={STATUSES.map((value) => ({ value, label: t(`status.${value}`) }))}
                onChange={(value) => void inbox.setStatus(id, value as ContactStatus)}
              />
            ) : (
              t(`status.${status}`)
            )}
          </dd>
        </div>
        <div>
          <dt>{t("field.priority")}</dt>
          <dd>
            {can.update ? (
              <InboxSelect
                name="message-priority"
                label={t("field.priority")}
                value={priority}
                options={PRIORITIES.map((value) => ({ value, label: t(`priority.${value}`) }))}
                onChange={(value) => void inbox.setPriority(id, value as ContactPriority)}
              />
            ) : (
              t(`priority.${priority}`)
            )}
          </dd>
        </div>
        <div>
          <dt>{t("field.category")}</dt>
          <dd>{t(`category.${message.category}`)}</dd>
        </div>
      </dl>

      <Conversation detail={detail} inbox={inbox} canRetry={can.update} />
      <Composer message={message} inbox={inbox} can={can} />
    </>
  );
}

function Act({ label, onClick, children }: { label: string; onClick: () => void; children: React.ReactNode }) {
  return (
    <button type="button" className="adm-act" aria-label={label} title={label} onClick={onClick}>
      {children}
    </button>
  );
}
