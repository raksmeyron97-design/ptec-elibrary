"use client";

import { useLocale, useTranslations } from "next-intl";
import { MailWarning, Clock3, RotateCcw } from "lucide-react";
import type { ContactDetail, RetryEmailKind } from "@/app/actions/contact-messages";
import { defaultReplySubject, fullTime, initials } from "./inbox-data";
import type { Inbox } from "./useInbox";

/** The reader's message, then notes and replies in the order they were written. */
export default function Conversation({
  detail,
  inbox,
  canRetry,
}: {
  detail: ContactDetail;
  inbox: Inbox;
  canRetry: boolean;
}) {
  const t = useTranslations("adminInbox");
  const { message, replies, notes } = detail;
  // Trying again resends the newest failed reply, so only that one offers it.
  const retryable = replies.findLast((reply) => reply.delivery_status === "failed")?.id;

  const items = [
    ...replies.map((reply) => ({ at: reply.created_at, reply, note: null })),
    ...notes.map((note) => ({ at: note.created_at, reply: null, note })),
  ].sort((a, b) => new Date(a.at).getTime() - new Date(b.at).getTime());

  const retry = (kind: RetryEmailKind) =>
    canRetry ? { onRetry: () => void inbox.retry(kind), busy: inbox.busy !== null, active: inbox.busy === kind } : {};

  return (
    <ul className="inbox-thread" aria-label={t("thread.label")}>
      <li>
        <Bubble kind="reader" tone={message.category} name={message.name} at={message.created_at} now={inbox.now}>
          {message.message}
        </Bubble>
        {(["admin_notification", "user_confirmation"] as const).map((kind) => {
          const status = message[`${kind}_status`];
          if (status === "sent") return null;
          return (
            <Event key={kind} failed={status === "failed"} {...(status === "failed" && retry(kind))}>
              {t(`event.${kind}.${status}`)}
            </Event>
          );
        })}
      </li>
      {items.map(({ reply, note }) =>
        reply ? (
          <li key={reply.id}>
            <Bubble
              kind="reply"
              name={reply.admin_name}
              at={reply.created_at}
              now={inbox.now}
              state={t(`delivery.state.${reply.delivery_status}`)}
              subject={reply.subject === defaultReplySubject(message.subject) ? undefined : reply.subject}
            >
              {reply.reply_body}
            </Bubble>
            {reply.delivery_status === "failed" && (
              <Event failed {...(reply.id === retryable && retry("last_reply"))}>
                {t("event.reply.failed")} {reply.email_error}
              </Event>
            )}
          </li>
        ) : (
          note && (
            <li key={note.id}>
              <Bubble kind="note" name={note.admin_name} at={note.created_at} now={inbox.now}>
                {note.note_body}
              </Bubble>
            </li>
          )
        ),
      )}
    </ul>
  );
}

function Bubble({
  kind,
  tone = kind,
  name,
  at,
  now,
  state,
  subject,
  children,
}: {
  kind: "reader" | "note" | "reply";
  /** Colour of the initials: the category for a reader, else the kind. */
  tone?: string;
  name: string;
  at: string;
  now: number;
  state?: string;
  subject?: string;
  children: string;
}) {
  const t = useTranslations("adminInbox");
  const locale = useLocale();
  return (
    <>
      <span className="inbox-face" data-tone={tone} aria-hidden="true">
        {initials(name)}
      </span>
      <article className="inbox-bubble" data-kind={kind}>
        <header>
          <b>{name}</b>
          <span>{t(`thread.${kind}`)}</span>
          {state && <span>{state}</span>}
          <time dateTime={at}>{fullTime(at, now, locale)}</time>
        </header>
        {subject && <p className="inbox-bubble-subject">{subject}</p>}
        <p>{children}</p>
      </article>
    </>
  );
}

function Event({
  failed,
  onRetry,
  busy,
  active,
  children,
}: {
  failed: boolean;
  onRetry?: () => void;
  busy?: boolean;
  active?: boolean;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminInbox.delivery");
  return (
    <div className="inbox-event" data-failed={failed || undefined}>
      {failed ? <MailWarning aria-hidden="true" /> : <Clock3 aria-hidden="true" />}
      <span>{children}</span>
      {onRetry && (
        <button type="button" className="adm-textbtn" disabled={busy} onClick={onRetry}>
          <RotateCcw aria-hidden="true" />
          {t(active ? "retrying" : "retry")}
        </button>
      )}
    </div>
  );
}
