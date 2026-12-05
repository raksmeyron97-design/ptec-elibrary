"use client";

import { useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Search, UserCheck } from "lucide-react";
import { ConfirmDialog, EmptyState, StatusBadge, useToast } from "@/components/admin/kit";
import type { StatusTone } from "@/components/admin/kit";
import { Field, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { MEMBERSHIP_TYPES, isMembershipType, type MembershipType } from "@/lib/institutional/policy";
import {
  NOTE_MAX,
  TERM_ACTIONS,
  allowedActions,
  defaultTermDate,
  latestTermDate,
  phnomPenhDate,
  type MembershipAction,
} from "@/lib/institutional/decision";
import {
  QUEUE_TABS,
  identityStale,
  queueState,
  tabView,
  type QueueMembership,
  type QueueState,
  type QueueTab,
} from "@/lib/institutional/queue";
import { decideMembership } from "../actions";

const STATE_TONE: Record<QueueState, StatusTone> = {
  pending: "warning",
  active: "success",
  expiring: "info",
  expired: "neutral",
  suspended: "danger",
  rejected: "neutral",
  unknown: "danger",
};

/** Reject and suspend take something away from a reader; the dialog says so in red. */
const DANGER_ACTIONS: readonly MembershipAction[] = ["reject", "suspend"];

/** One formatter per locale, built once — a queue renders several dates per row. */
const DATE_FORMATS = {
  km: new Intl.DateTimeFormat("km-KH", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Phnom_Penh" }),
  en: new Intl.DateTimeFormat("en-GB", { day: "numeric", month: "short", year: "numeric", timeZone: "Asia/Phnom_Penh" }),
};

function formatDate(iso: string | null, locale: string): string {
  if (!iso) return "—";
  return DATE_FORMATS[locale === "km" ? "km" : "en"].format(new Date(iso));
}

/** Keep the tab and the search in the address bar, so a reload or a shared link lands in the same place. */
function syncUrl(nextTab: QueueTab, nextQuery: string) {
  const params = new URLSearchParams();
  if (nextTab !== "pending") params.set("tab", nextTab);
  if (nextQuery.trim()) params.set("q", nextQuery.trim());
  const qs = params.toString();
  window.history.replaceState(null, "", qs ? `?${qs}` : window.location.pathname);
}

type Dialog = { row: QueueMembership; action: MembershipAction };

export default function MembershipsClient({
  rows,
  counts,
  initialTab,
  initialQuery,
  viewerId,
  nowIso,
  canOpenProfile,
}: {
  rows: QueueMembership[];
  counts: Record<QueueTab, number>;
  initialTab: QueueTab;
  initialQuery: string;
  viewerId: string;
  /** The server's clock at render, so the list and its counts agree on what has expired. */
  nowIso: string;
  canOpenProfile: boolean;
}) {
  const t = useTranslations("adminMemberships");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const canDecide = useCan("memberships.decide");
  const now = useMemo(() => new Date(nowIso), [nowIso]);

  const [tab, setTab] = useState<QueueTab>(initialTab);
  const [query, setQuery] = useState(initialQuery);
  const [dialog, setDialog] = useState<Dialog | null>(null);
  const [type, setType] = useState<MembershipType>("student");
  const [validUntil, setValidUntil] = useState("");
  const [note, setNote] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [busy, startTransition] = useTransition();

  const visible = useMemo(() => tabView(rows, tab, query, now), [rows, tab, query, now]);

  function open(row: QueueMembership, action: MembershipAction) {
    const startType: MembershipType =
      action === "approve"
        ? (isMembershipType(row.requestedType) ? row.requestedType : "student")
        : (isMembershipType(row.membershipType) ? row.membershipType : "student");
    setType(startType);
    setValidUntil(defaultTermDate(startType, now) ?? "");
    setNote(row.internalNote ?? "");
    setError(null);
    setDialog({ row, action });
  }

  function changeType(next: MembershipType) {
    setType(next);
    setValidUntil(defaultTermDate(next, now) ?? "");
  }

  function confirm() {
    if (!dialog) return;
    const { row, action } = dialog;
    const takesTerm = TERM_ACTIONS.includes(action);
    startTransition(async () => {
      let result;
      try {
        result = await decideMembership({
          userId: row.userId,
          action,
          expectedVersion: row.version,
          ...(takesTerm ? { type, validUntil } : {}),
          // Send the note only when it changed: an untouched note is left exactly as stored.
          ...(note.trim() !== (row.internalNote ?? "").trim() ? { note } : {}),
        });
      } catch {
        result = { ok: false as const, error: "failed" as const };
      }
      if (result.ok) {
        toast.success(t(`done.${action}`, { name: row.name ?? row.institutionalEmail }));
        setDialog(null);
        router.refresh();
        return;
      }
      if (result.error === "stale" || result.error === "not_found") {
        toast.warning(t(`errors.${result.error}`));
        setDialog(null);
        router.refresh();
        return;
      }
      // A refusal the reader can fix stays in the dialog, next to the field it is about.
      setError(t(`errors.${result.error}`));
    });
  }

  const dialogTakesTerm = dialog ? TERM_ACTIONS.includes(dialog.action) : false;
  const tomorrow = phnomPenhDate(new Date(now.getTime() + 24 * 60 * 60 * 1000));

  return (
    <div className="space-y-4">
      <div className="flex flex-wrap items-center justify-between gap-3">
        <fieldset className="flex flex-wrap gap-1.5">
          <legend className="sr-only">{t("tabsLabel")}</legend>
          {QUEUE_TABS.map((key) => (
            <button
              key={key}
              type="button"
              aria-pressed={tab === key}
              onClick={() => {
                setTab(key);
                syncUrl(key, query);
              }}
              className={`focus-field inline-flex items-center gap-1.5 rounded-lg border px-3 py-1.5 text-[13px] font-semibold transition ${
                tab === key ? "border-brand bg-brand text-white" : "border-divider bg-bg-surface text-text-body hover:bg-paper"
              }`}
            >
              {t(`tabs.${key}`)}
              <span className={tab === key ? "text-white/80" : "text-text-muted"}>{counts[key]}</span>
            </button>
          ))}
        </fieldset>
        <label className="relative block w-full sm:w-72">
          <span className="sr-only">{t("search")}</span>
          <Search className="pointer-events-none absolute start-3 top-1/2 size-4 -translate-y-1/2 text-text-muted" aria-hidden="true" />
          <input
            type="search"
            value={query}
            onChange={(e) => {
              setQuery(e.target.value);
              syncUrl(tab, e.target.value);
            }}
            placeholder={t("searchPlaceholder")}
            className="focus-field h-10 w-full rounded-lg border border-divider bg-bg-surface ps-9 pe-3 text-sm"
          />
        </label>
      </div>

      {visible.length === 0 ? (
        <EmptyState
          icon={<UserCheck className="size-6" aria-hidden="true" />}
          title={query.trim() ? t("empty.search") : t(`empty.${tab}`)}
        />
      ) : (
        <ul className="divide-y divide-divider overflow-hidden rounded-2xl border border-divider bg-bg-surface">
          {visible.map((row) => {
            const state = queueState(row, now);
            const own = row.userId === viewerId;
            const actions = canDecide ? allowedActions({ user_id: row.userId, status: row.status }, viewerId) : [];
            return (
              <li key={row.userId} className="flex flex-col gap-3 px-5 py-4 lg:flex-row lg:items-start lg:justify-between">
                <div className="min-w-0 space-y-1.5">
                  <div className="flex flex-wrap items-center gap-2">
                    {canOpenProfile ? (
                      <Link href={`/admin/users/${row.userId}`} className="focus-field rounded font-semibold text-text-heading hover:underline">
                        {row.name ?? t("noName")}
                      </Link>
                    ) : (
                      <span className="font-semibold text-text-heading">{row.name ?? t("noName")}</span>
                    )}
                    <StatusBadge tone={STATE_TONE[state]}>{t(`state.${state}`)}</StatusBadge>
                    {identityStale(row, now) && <StatusBadge tone="warning">{t("identityStale")}</StatusBadge>}
                  </div>
                  <div className="break-all text-sm text-text-body">{row.institutionalEmail}</div>
                  <dl className="flex flex-wrap gap-x-5 gap-y-1 text-[12.5px] text-text-muted">
                    <div>
                      <dt className="inline">{t("fields.requested")}: </dt>
                      <dd className="inline">
                        {isMembershipType(row.requestedType) ? t(`types.${row.requestedType}`) : "—"} · {formatDate(row.createdAt, locale)}
                      </dd>
                    </div>
                    {isMembershipType(row.membershipType) && (
                      <div>
                        <dt className="inline">{t("fields.type")}: </dt>
                        <dd className="inline">{t(`types.${row.membershipType}`)}</dd>
                      </div>
                    )}
                    {(row.status === "active" || row.status === "suspended") && (
                      <div>
                        <dt className="inline">{t("fields.validUntil")}: </dt>
                        <dd className="inline">{row.validUntil ? formatDate(row.validUntil, locale) : t("openEnded")}</dd>
                      </div>
                    )}
                    <div>
                      <dt className="inline">{t("fields.identityVerified")}: </dt>
                      <dd className="inline">{formatDate(row.identityVerifiedAt, locale)}</dd>
                    </div>
                    {row.decidedAt && (
                      <div>
                        <dt className="inline">{t("fields.decided")}: </dt>
                        <dd className="inline">
                          {formatDate(row.decidedAt, locale)}
                          {row.decidedByName ? ` · ${row.decidedByName}` : ""}
                        </dd>
                      </div>
                    )}
                  </dl>
                  {row.internalNote && (
                    <p className="max-w-2xl rounded-lg bg-paper px-3 py-2 text-[12.5px] text-text-body">
                      <span className="font-semibold">{t("fields.note")}: </span>
                      {row.internalNote}
                    </p>
                  )}
                </div>

                <div className="flex shrink-0 flex-wrap items-center gap-2">
                  {own && canDecide ? (
                    <span className="text-[12.5px] text-text-muted">{t("ownMembership")}</span>
                  ) : (
                    actions.map((action) => (
                      <button
                        key={action}
                        type="button"
                        onClick={() => open(row, action)}
                        className={
                          DANGER_ACTIONS.includes(action)
                            ? "focus-field rounded-lg border border-danger-line px-3 py-1.5 text-[12.5px] font-semibold text-danger-text hover:bg-danger-soft"
                            : action === "approve" || action === "renew" || action === "reactivate"
                              ? "focus-field rounded-lg bg-brand px-3 py-1.5 text-[12.5px] font-semibold text-white hover:bg-brand-hover"
                              : "focus-field rounded-lg border border-divider px-3 py-1.5 text-[12.5px] font-semibold text-text-body hover:bg-paper"
                        }
                      >
                        {t(`actions.${action}`)}
                      </button>
                    ))
                  )}
                </div>
              </li>
            );
          })}
        </ul>
      )}

      <ConfirmDialog
        open={dialog !== null}
        tone={dialog && DANGER_ACTIONS.includes(dialog.action) ? "danger" : "brand"}
        title={dialog ? t(`dialog.${dialog.action}.title`) : ""}
        confirmLabel={dialog ? t(`actions.${dialog.action}`) : ""}
        busy={busy}
        onCancel={() => !busy && setDialog(null)}
        onConfirm={confirm}
        description={
          dialog && (
            <div className="space-y-4">
              <div>
                {t(`dialog.${dialog.action}.body`, {
                  name: dialog.row.name ?? dialog.row.institutionalEmail,
                  email: dialog.row.institutionalEmail,
                })}
              </div>
              {dialogTakesTerm && (
                <>
                  <Field label={t("fields.type")} required>
                    {(p) => (
                      <select {...p} value={type} onChange={(e) => changeType(e.target.value as MembershipType)} disabled={busy}>
                        {MEMBERSHIP_TYPES.map((m) => (
                          <option key={m} value={m}>
                            {t(`types.${m}`)}
                          </option>
                        ))}
                      </select>
                    )}
                  </Field>
                  <Field
                    label={t("fields.validUntil")}
                    hint={type === "student" ? t("hints.studentTerm", { date: formatDate(`${latestTermDate("student", now)}T12:00:00+07:00`, locale) }) : t("hints.openEnded")}
                  >
                    {(p) => (
                      <input
                        {...p}
                        type="date"
                        value={validUntil}
                        min={tomorrow}
                        max={latestTermDate(type, now)}
                        onChange={(e) => setValidUntil(e.target.value)}
                        disabled={busy}
                      />
                    )}
                  </Field>
                </>
              )}
              <Field label={t("fields.note")} hint={t("hints.note")}>
                {(p) => (
                  <textarea
                    {...p}
                    className={TEXTAREA_CLASS}
                    rows={3}
                    maxLength={NOTE_MAX}
                    value={note}
                    onChange={(e) => setNote(e.target.value)}
                    disabled={busy}
                  />
                )}
              </Field>
              {error && (
                <p role="alert" className="rounded-lg border border-danger-line bg-danger-soft px-3 py-2 text-[12.5px] text-danger-text">
                  {error}
                </p>
              )}
            </div>
          )
        }
      />
    </div>
  );
}
