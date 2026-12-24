"use client";

import { useId, useRef, useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import {
  CheckCircle2, ChevronLeft, ChevronRight, Clock3, Flag, Mail, MailWarning, Reply, SlidersHorizontal,
} from "lucide-react";
import type { ContactMessage, ContactStatusFilter } from "@/app/actions/contact-messages";
import { CONTACT_CATEGORIES, type ContactCategory } from "@/lib/contact/validate";
import { EmptyState, SearchField } from "@/components/admin/kit";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { groupByDay, hasFailedDelivery, initials, NARROWER, PAGE_SIZE, rowTime, tabOf } from "./inbox-data";
import InboxSelect from "./InboxSelect";
import type { Inbox } from "./useInbox";

export default function MessageList({
  inbox,
  onOpen,
}: {
  inbox: Inbox;
  onOpen: (message: ContactMessage, index: number) => void;
}) {
  const t = useTranslations("adminInbox");
  const nf = numberFormat(useLocale());
  const [searchInput, setSearchInput] = useState("");
  const { list, now, query, pages } = inbox;

  const from = (list.page - 1) * PAGE_SIZE + 1;
  const to = Math.min(list.page * PAGE_SIZE, list.total);

  return (
    <section className="adm-pane inbox-list" aria-label={t("list.label")} aria-busy={inbox.loadingList}>
      <Tools
        inbox={inbox}
        searchInput={searchInput}
        onSearch={(value) => {
          setSearchInput(value);
          inbox.search(value);
        }}
      />

      <div className="inbox-rows">
        {list.messages.length === 0 ? (
          <EmptyState
            icon={<Mail />}
            title={t(query.search ? "empty.searchTitle" : "empty.title")}
            description={t(query.search ? "empty.searchBody" : "empty.body")}
          />
        ) : (
          groupByDay(list.messages, now).map(({ group, messages }) => (
            <section key={group} aria-labelledby={`inbox-${group}`}>
              <h2 id={`inbox-${group}`} className="inbox-day">{t(`day.${group}`)}</h2>
              <ul>
                {messages.map((message) => (
                  <li key={message.id}>
                    <Row
                      message={message}
                      now={now}
                      selected={message.id === inbox.selectedId}
                      onOpen={() => onOpen(message, list.messages.indexOf(message))}
                    />
                  </li>
                ))}
              </ul>
            </section>
          ))
        )}
      </div>

      <div className="inbox-pages">
        <p role="status">
          {pages > 1
            ? t("list.range", { from: nf.format(from), to: nf.format(to), total: nf.format(list.total) })
            : list.total > 0 && t("list.count", { count: list.total })}
        </p>
        {pages > 1 && (
          <>
            <button
              type="button"
              className="adm-act"
              aria-label={t("list.previousPage")}
              disabled={list.page <= 1 || inbox.loadingList}
              onClick={() => inbox.goToPage(list.page - 1)}
            >
              <ChevronLeft aria-hidden="true" />
            </button>
            <button
              type="button"
              className="adm-act"
              aria-label={t("list.nextPage")}
              disabled={list.page >= pages || inbox.loadingList}
              onClick={() => inbox.goToPage(list.page + 1)}
            >
              <ChevronRight aria-hidden="true" />
            </button>
          </>
        )}
      </div>
    </section>
  );
}

function Tools({
  inbox,
  searchInput,
  onSearch,
}: {
  inbox: Inbox;
  searchInput: string;
  onSearch: (value: string) => void;
}) {
  const t = useTranslations("adminInbox");
  const nf = numberFormat(useLocale());
  const [open, setOpen] = useState(false);
  const button = useRef<HTMLButtonElement>(null);
  const panelId = useId();
  const { query, list } = inbox;

  const narrowed = NARROWER.some((status) => status === query.status);
  const active = Number(narrowed) + Number(query.category !== "all");

  return (
    <div className="inbox-tools">
      <div className="inbox-find">
        <SearchField value={searchInput} onChange={onSearch} placeholder={t("list.search")} />
        <button
          ref={button}
          type="button"
          className="adm-act"
          aria-label={active ? t("filter.openActive", { count: active }) : t("filter.open")}
          aria-expanded={open}
          aria-controls={open ? panelId : undefined}
          onClick={() => setOpen((value) => !value)}
        >
          <SlidersHorizontal aria-hidden="true" />
          {active > 0 && <b aria-hidden="true">{active}</b>}
        </button>
      </div>
      {open && (
        <div
          id={panelId}
          className="inbox-filters"
          role="group"
          aria-label={t("filter.open")}
          onKeyDown={(e) => {
            // An open dropdown takes the first Escape for itself.
            if (e.key !== "Escape" || e.defaultPrevented) return;
            setOpen(false);
            button.current?.focus();
          }}
        >
          <div>
            <label htmlFor={`${panelId}-status`}>{t("field.status")}</label>
            <InboxSelect
              id={`${panelId}-status`}
              name="inbox-status"
              appearance="field"
              label={t("field.status")}
              value={narrowed ? query.status : "any"}
              options={[
                { value: "any", label: t("filter.anyStatus") },
                ...NARROWER.map((status) => ({
                  value: status,
                  label: `${t(`status.${status}`)} (${nf.format(list.counts[status])})`,
                })),
              ]}
              onChange={(value) =>
                inbox.filter({ status: value === "any" ? tabOf(query.status) : (value as ContactStatusFilter) })
              }
            />
          </div>
          <div>
            <label htmlFor={`${panelId}-category`}>{t("field.category")}</label>
            <InboxSelect
              id={`${panelId}-category`}
              name="inbox-category"
              appearance="field"
              label={t("field.category")}
              value={query.category}
              options={[
                { value: "all", label: t("filter.anyCategory") },
                ...CONTACT_CATEGORIES.map((category) => ({ value: category, label: t(`category.${category}`) })),
              ]}
              onChange={(value) => inbox.filter({ category: value as ContactCategory | "all" })}
            />
          </div>
        </div>
      )}
    </div>
  );
}

function Row({
  message,
  now,
  selected,
  onOpen,
}: {
  message: ContactMessage;
  now: number;
  selected: boolean;
  onOpen: () => void;
}) {
  const t = useTranslations("adminInbox");
  const locale = useLocale();
  const unread = message.status === "new";
  const failed = hasFailedDelivery(message);
  const high = message.priority === "high";
  // The marks are icons, so their meaning is written out for screen readers.
  const words = [
    unread && t("list.unread"),
    high && t("list.highPriority"),
    failed ? t("status.email_failed") : !unread && t(`status.${message.status}`),
  ].filter(Boolean);

  return (
    <button
      type="button"
      className="adm-pane-row inbox-row"
      data-message={message.id}
      data-unread={unread || undefined}
      aria-current={selected || undefined}
      title={message.message.replace(/\s+/g, " ").trim().slice(0, 130)}
      onClick={onOpen}
    >
      <span className="inbox-face" data-tone={message.category} aria-hidden="true">
        {initials(message.name)}
      </span>
      <span className="inbox-row-text">
        <span>
          <span className="inbox-row-name">{message.name}</span>
          {unread && <i className="inbox-dot" aria-hidden="true" />}
          <time dateTime={message.created_at}>{rowTime(message.created_at, now, locale)}</time>
        </span>
        <span>
          <span className="inbox-row-subject">{message.subject}</span>
          <span className="inbox-marks" aria-hidden="true">
            {high && <Flag data-mark="high" />}
            {failed ? (
              <MailWarning data-mark="failed" />
            ) : message.status === "pending_reply" ? (
              <Clock3 />
            ) : message.status === "replied" ? (
              <Reply />
            ) : message.status === "closed" ? (
              <CheckCircle2 />
            ) : null}
          </span>
        </span>
        <span className="sr-only">{words.join(", ")}</span>
      </span>
    </button>
  );
}
