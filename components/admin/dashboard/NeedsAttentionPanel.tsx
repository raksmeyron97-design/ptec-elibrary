"use client";

import { useState, type ReactNode } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import type { ActionCenterData, ActionItem, ActionSeverity } from "@/lib/admin/intelligence";
import { numberFormat, relativeFromNow } from "./formatters";

/** Most urgent first. The heading of each group carries the word, so a row
 *  never depends on its colour. */
const GROUPS: { severity: ActionSeverity; status: string }[] = [
  { severity: "critical", status: "dash-status--crit" },
  { severity: "warning", status: "dash-status--warn" },
  { severity: "pending", status: "dash-status--info" },
  { severity: "info", status: "dash-status--neutral" },
];

const DEFAULT_VISIBLE = 6;

/**
 * "Needs attention": the queue, most urgent first. A row says how many, what,
 * which part of the library and since when, and the whole row leads to the
 * place that fixes it.
 *
 * "View all" opens the queue in full: every item with why it matters, its
 * measured effect and other places to look, then the checks that pass. These
 * alerts are worked out from live data rather than stored, so they cannot be
 * dismissed; they clear when the cause is fixed.
 */
export default function NeedsAttentionPanel({ data, health }: { data: ActionCenterData; health?: ReactNode }) {
  const t = useTranslations("adminDashboard.actionCenter");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const [expanded, setExpanded] = useState(false);

  // "now" is the server's generation time, so server and client agree.
  const now = new Date(data.generatedAt).getTime();
  const ordered = GROUPS.flatMap(({ severity }) => data.items.filter((i) => i.severity === severity));
  const visible = expanded ? ordered : ordered.slice(0, DEFAULT_VISIBLE);

  const row = (item: ActionItem) => {
    const since = item.oldestAt ? relativeFromNow(locale, item.oldestAt, now) : "";
    const count = nf.format(item.count);
    return (
      <li key={item.key} className="dash-task">
        <span className="dash-count" data-long={count.length > 3 ? "" : undefined} aria-hidden="true">
          {count}
        </span>
        <div className="min-w-0">
          <Link
            href={item.href}
            className="dash-task-name"
            title={t(`action.${item.key}`)}
            aria-label={`${t(`items.${item.key}`, { count: item.count })}. ${t(`action.${item.key}`)}`}
          >
            {t(`subject.${item.key}`, { count: item.count })}
          </Link>
          <p className="dash-small">
            {t(`module.${item.module}`)}
            {since && ` · ${since}`}
          </p>
          {expanded && (
            <div className="dash-task-more">
              <p className="dash-small">{t(`explain.${item.key}`)}</p>
              {item.impact && (
                <p className="dash-small">{t(`impact.${item.impact.key}`, { count: nf.format(item.impact.value) })}</p>
              )}
              {item.secondary?.map((other) => (
                <Link key={other.key} href={other.href} className="dash-link me-4">
                  {t(`secondary.${other.key}`)}
                </Link>
              ))}
            </div>
          )}
        </div>
      </li>
    );
  };

  return (
    <section id="attention" aria-labelledby="attention-heading" className="dash-sec">
      <div className="dash-head">
        <h2 id="attention-heading" className="dash-h">
          {t("title")}
        </h2>
        {(ordered.length > 0 || data.passedKeys.length > 0) && (
          <button type="button" aria-expanded={expanded} onClick={() => setExpanded((v) => !v)} className="dash-link">
            {expanded ? t("showLess") : t("viewAll", { count: ordered.length })}
          </button>
        )}
      </div>

      {health}

      {ordered.length === 0 && <p className="dash-none">{t("allClear")}</p>}
      {GROUPS.map(({ severity, status }) => {
        const items = visible.filter((i) => i.severity === severity);
        if (items.length === 0) return null;
        return (
          <div key={severity} className={status}>
            <h3 className="dash-group">{t(`severity.${severity}`)}</h3>
            <ul className="dash-tasks">{items.map(row)}</ul>
          </div>
        );
      })}

      {expanded && data.passedKeys.length > 0 && (
        <div className="dash-status--ok">
          <h3 className="dash-group">{t("passed", { count: data.passedKeys.length })}</h3>
          <p className="dash-note">{data.passedKeys.map((key) => t(`checkName.${key}`)).join(", ")}</p>
          <p className="dash-small mt-1">{t("clearExplain")}</p>
        </div>
      )}
    </section>
  );
}
