"use client";

// One page of server-filtered events. This component never filters, sorts or
// counts: doing any of that here would make the visible list disagree with the
// counts above it. The columns are for scanning; everything else is in the
// panel a row opens.

import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import { Nothing } from "@/components/admin/insights/parts";
import type { ActivityEvent } from "@/lib/admin/activity-log-shared";
import { StatusWord, actionKey } from "./logs-ui";
import type { TimeParts } from "./time";

export type EmptyKind = "none" | "filtered" | "secure";

export default function ActivityTable({
  events, emptyKind, onOpen, onClearFilters, fmt,
}: {
  events: ActivityEvent[];
  emptyKind: EmptyKind;
  onOpen: (event: ActivityEvent) => void;
  onClearFilters: () => void;
  fmt: (iso: string) => TimeParts;
}) {
  const t = useTranslations("adminLogs");

  // Three different nothings: a quiet library is a fact, a filter that hides
  // everything is a dead end that needs a way out.
  if (events.length === 0) {
    return (
      <Nothing title={t(`empty.${emptyKind}Title`)}>
        <p>{t(`empty.${emptyKind}Body`)}</p>
        {emptyKind === "filtered" && (
          <button type="button" className="adm-link" onClick={onClearFilters}>{t("empty.clear")}</button>
        )}
      </Nothing>
    );
  }

  return (
    <div className="slog-list ains-overflow">
      <table className="adm-table ains-table slog-table">
        <caption className="sr-only">{t("table.caption")}</caption>
        <thead>
          <tr>
            {(["time", "actor", "action", "resource", "status"] as const).map((key) => (
              <th key={key} scope="col">{t(`table.${key}`)}</th>
            ))}
            <th scope="col"><span className="sr-only">{t("table.details")}</span></th>
          </tr>
        </thead>
        <tbody>
          {events.map((event) => <Row key={event.id} event={event} onOpen={onOpen} time={fmt(event.occurredAt)} />)}
        </tbody>
      </table>
    </div>
  );
}

function Row({ event, onOpen, time }: { event: ActivityEvent; onOpen: (event: ActivityEvent) => void; time: TimeParts }) {
  const t = useTranslations("adminLogs");
  const action = t(`action.${actionKey(event)}`);
  const actor = event.isAnon ? t("anon") : (event.actorName ?? t("drawer.notAvailable"));
  const resource = event.resourceTitle ?? t("resource.unknown");
  // One sentence for the whole row: "View details" twenty times names nothing.
  const label = t("table.rowLabel", { action, actor, resource, time: time.exact });

  return (
    <tr onClick={() => onOpen(event)}>
      <td>
        {time.exact}
        <span className="adm-meta sec-inline"> {time.relative}</span>
      </td>
      <td>
        {event.isAnon ? (
          <span className="slog-anon">{actor}</span>
        ) : (
          <span className="slog-who">
            <Avatar url={event.actorAvatar} name={event.actorName} email={event.actorEmail ?? ""} size={32} />
            {/* The email arrives masked for viewers who may not see it. */}
            <span>
              <b>{actor}</b>
              {event.actorEmail && <span className="adm-meta block">{event.actorEmail}</span>}
            </span>
          </span>
        )}
      </td>
      <td data-label={t("table.action")}>{action}</td>
      <td>
        <span className="adm-title" dir="auto">{resource}</span>
        <span className="adm-meta block">{t(`resource.${event.resourceType}`)}</span>
      </td>
      <td data-label={t("table.status")}>
        <StatusWord status={event.eventStatus}>{t(`status.${event.eventStatus}`)}</StatusWord>
        {event.denialReason && <span className="adm-meta sec-inline"> {t(`reason.${event.denialReason}`)}</span>}
      </td>
      <td>
        <button
          type="button"
          className="adm-act"
          aria-label={label}
          title={t("table.viewDetails")}
          onClick={(click) => {
            click.stopPropagation();
            onOpen(event);
          }}
        >
          <ChevronRight aria-hidden="true" />
        </button>
      </td>
    </tr>
  );
}
