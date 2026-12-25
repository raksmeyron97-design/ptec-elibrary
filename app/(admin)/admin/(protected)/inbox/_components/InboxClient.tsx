"use client";

import { useEffect, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { MailOpen } from "lucide-react";
import type { ContactMessage, ContactStatusFilter, ListContactMessagesResult } from "@/app/actions/contact-messages";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { ConfirmDialog, EmptyState, PageHeader, PageTabs } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { TABS, tabOf } from "./inbox-data";
import MessageDetail from "./MessageDetail";
import MessageList from "./MessageList";
import { useInbox } from "./useInbox";

export type InboxCan = { update: boolean; reply: boolean; delete: boolean };

/* On a phone the list and the message are two screens (app/admin-work.css). */
const isPhone = () => window.matchMedia("(max-width: 767px)").matches;

export default function InboxClient({ initial, openedAt }: { initial: ListContactMessagesResult; openedAt: string }) {
  const t = useTranslations("adminInbox");
  const nf = numberFormat(useLocale());
  const inbox = useInbox(initial, openedAt);

  /* `contact: read` opens the inbox and every message in it, with its notes
     and delivery history. What it does not open is anything that leaves a
     mark. app/actions/contact-messages.ts checks each of these again and is
     the boundary; here they only decide what to draw. */
  const can: InboxCan = {
    update: useCan("inbox.update"),
    reply: useCan("inbox.reply"),
    delete: useCan("inbox.delete"),
  };

  // The kind and the subject outlive `asking`, so the text does not change
  // while the dialog fades out.
  const [asking, setAsking] = useState(false);
  const [question, setQuestion] = useState({ kind: "spam" as "spam" | "delete", id: "", subject: "" });
  const [answering, setAnswering] = useState(false);

  const root = useRef<HTMLDivElement>(null);
  const split = useRef<HTMLDivElement>(null);
  const listScroll = useRef(0);
  const scroller = () => root.current?.closest<HTMLElement>(".adm-main") ?? null;

  const { detail, selectedId } = inbox;
  const openedId = detail?.message.id;
  useEffect(() => {
    if (openedId && isPhone()) root.current?.querySelector<HTMLElement>(".inbox-who h2")?.focus({ preventScroll: true });
  }, [openedId]);

  function open(message: ContactMessage, index: number) {
    const main = scroller();
    if (main && !selectedId) listScroll.current = main.scrollTop;
    void inbox.open(message, index);
    showTop();
  }

  /** A long conversation leaves the page scrolled; the next starts at its top. */
  function showTop() {
    const main = scroller();
    if (!main || !split.current) return;
    if (isPhone()) main.scrollTop = 0;
    else if (split.current.getBoundingClientRect().top < main.getBoundingClientRect().top) split.current.scrollIntoView();
  }

  function back() {
    const id = selectedId;
    inbox.close();
    // After the list is on screen again.
    requestAnimationFrame(() => {
      const main = scroller();
      if (main) main.scrollTop = listScroll.current;
      root.current?.querySelector<HTMLElement>(`[data-message="${id}"]`)?.focus({ preventScroll: true });
    });
  }

  function cancel() {
    setAsking(false);
    root.current?.querySelector<HTMLElement>(".inbox-more")?.focus();
  }

  async function confirm() {
    setAnswering(true);
    if (question.kind === "delete") await inbox.remove(question.id);
    else await inbox.setStatus(question.id, "spam");
    setAnswering(false);
    setAsking(false);
  }

  return (
    <div ref={root} className="adm-page inbox" data-view={selectedId ? "record" : "list"}>
      <PageHeader title={t.rich("title", { em: (chunks) => <em>{chunks}</em> })} description={t("note")} />
      <PageTabs
        tabs={TABS.map((key) => ({ key, label: t(`tab.${key}`), count: inbox.list.counts[key] }))}
        active={tabOf(inbox.query.status)}
        label={t("tab.label")}
        format={(count) => nf.format(count)}
        onSelect={(key) => void inbox.filter({ status: key as ContactStatusFilter })}
      />

      <div ref={split} className="adm-split" data-view={selectedId ? "record" : "list"}>
        <MessageList inbox={inbox} onOpen={open} />
        <section className="adm-open" aria-label={t("thread.region")} aria-busy={Boolean(selectedId && !detail)}>
          {detail ? (
            <div key={detail.message.id} className="adm-swap">
              <MessageDetail
                detail={detail}
                inbox={inbox}
                can={can}
                onBack={back}
                onStep={(direction) => {
                  void inbox.step(direction);
                  showTop();
                }}
                onAsk={(kind) => {
                  setQuestion({ kind, id: detail.message.id, subject: detail.message.subject });
                  setAsking(true);
                }}
              />
            </div>
          ) : selectedId ? (
            <p className="inbox-wait" role="status">{t("thread.loading")}</p>
          ) : (
            <EmptyState icon={<MailOpen />} title={t("empty.noneTitle")} description={t("empty.noneBody")} />
          )}
        </section>
      </div>

      <ConfirmDialog
        open={asking}
        title={t(`confirm.${question.kind}.title`)}
        description={t.rich(`confirm.${question.kind}.body`, {
          subject: question.subject,
          b: (chunks) => <b>{chunks}</b>,
        })}
        confirmLabel={t(`confirm.${question.kind}.yes`)}
        tone={question.kind === "delete" ? "danger" : "brand"}
        busy={answering}
        onCancel={cancel}
        onConfirm={confirm}
      />
    </div>
  );
}
