"use client";

import { useMemo, useRef, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Ban, CalendarPlus, CircleCheck, RotateCcw, UserCheck, UserX, type LucideIcon } from "lucide-react";
import { ConfirmDialog, EmptyState, PageHeader, PageTabs, SearchField, useToast } from "@/components/admin/kit";
import { relativeFromNow } from "@/components/admin/dashboard/formatters";
import { Figures, Pick, plainDate } from "@/components/admin/users/parts";
import { BTN_PRIMARY, Field, FormSelect, TEXTAREA_CLASS } from "@/components/admin/kit/form";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { IDENTITY_REVERIFY_DAYS, MEMBERSHIP_TYPES, isMembershipType, type MembershipType } from "@/lib/institutional/policy";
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
  EXPIRING_SOON_DAYS,
  QUEUE_TABS,
  identityStale,
  queueState,
  tabView,
  type QueueMembership,
  type QueueState,
  type QueueTab,
} from "@/lib/institutional/queue";
import { decideMembership } from "../actions";

const STATE_CLASS: Record<QueueState, string> = {
  pending: "adm-word--wait",
  active: "adm-word--ok",
  expiring: "adm-word--wait",
  expired: "adm-word--plain",
  suspended: "adm-word--bad",
  rejected: "adm-word--plain",
  unknown: "adm-word--bad",
};

/** Reject and suspend take something away from a reader; the dialog says so in red. */
const DANGER_ACTIONS: readonly MembershipAction[] = ["reject", "suspend"];

const ACTION_ICON: Record<MembershipAction, LucideIcon> = {
  approve: UserCheck,
  reject: UserX,
  suspend: Ban,
  reactivate: CircleCheck,
  renew: CalendarPlus,
  reopen: RotateCcw,
};

/** How lately the reader's Google account was checked. */
type Check = "all" | "fresh" | "stale";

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

  const [typeFilter, setTypeFilter] = useState("all");
  const [check, setCheck] = useState<Check>("all");
  const list = useRef<HTMLTableElement>(null);

  const visible = useMemo(
    () =>
      tabView(rows, tab, query, now).filter(
        (row) =>
          (typeFilter === "all" || (row.membershipType ?? row.requestedType) === typeFilter) &&
          (check === "all" || identityStale(row, now) === (check === "stale")),
      ),
    [rows, tab, query, now, typeFilter, check],
  );
  const filtered = query.trim() !== "" || typeFilter !== "all" || check !== "all";

  const figures = useMemo(() => {
    const members = tabView(rows, "active", "", now);
    const ofType = (m: MembershipType) => members.filter((r) => r.membershipType === m).length;
    const oldest = tabView(rows, "pending", "", now)[0];
    return [
      {
        key: "pending",
        value: counts.pending,
        label: t("stats.pending"),
        note: oldest ? t("stats.oldest", { when: relativeFromNow(locale, oldest.createdAt, now.getTime()) }) : t("stats.nobodyWaits"),
      },
      {
        key: "active",
        value: counts.active,
        label: t("stats.active"),
        note: t("stats.byType", { student: ofType("student"), staff: ofType("staff"), other: ofType("other") }),
      },
      { key: "expiring", value: counts.expiring, label: t("stats.expiring"), note: t("stats.within", { days: EXPIRING_SOON_DAYS }) },
      {
        key: "stale",
        value: members.filter((r) => identityStale(r, now)).length,
        label: t("stats.stale"),
        note: t("stats.staleNote", { days: IDENTITY_REVERIFY_DAYS }),
      },
    ];
  }, [rows, counts, now, locale, t]);

  function selectTab(key: QueueTab) {
    setTab(key);
    syncUrl(key, query);
  }

  /** Show the waiting list from its top and put the keyboard on the oldest request. */
  function openNext() {
    setTab("pending");
    setQuery("");
    setTypeFilter("all");
    setCheck("all");
    syncUrl("pending", "");
    requestAnimationFrame(() => {
      const first = list.current?.querySelector<HTMLElement>("tbody button");
      first?.scrollIntoView({ block: "center" });
      first?.focus();
    });
  }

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
    <div className="ppl adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          counts.pending > 0 && (
            <button type="button" onClick={openNext} className={BTN_PRIMARY}>
              <UserCheck size={17} aria-hidden="true" /> {t("openNext")}
            </button>
          )
        }
      />
      <Figures items={figures} label={t("stats.label")} />
      <PageTabs
        tabs={QUEUE_TABS.map((key) => ({ key, label: t(`tabs.${key}`), count: counts[key] }))}
        active={tab}
        label={t("tabsLabel")}
        onSelect={(key) => selectTab(key as QueueTab)}
      />

      <div className="ppl-tools" style={{ "--picks": 2 } as React.CSSProperties}>
        <SearchField
          value={query}
          onChange={(next) => {
            setQuery(next);
            syncUrl(tab, next);
          }}
          placeholder={t("searchPlaceholder")}
        />
        <Pick
          name="membership-type"
          label={t("filters.type")}
          value={typeFilter}
          onChange={setTypeFilter}
          options={[{ value: "all", label: t("filters.allTypes") }, ...MEMBERSHIP_TYPES.map((m) => ({ value: m, label: t(`types.${m}`) }))]}
        />
        <Pick
          name="membership-check"
          label={t("filters.check")}
          value={check}
          onChange={(v) => setCheck(v as Check)}
          options={(["all", "fresh", "stale"] as const).map((c) => ({ value: c, label: t(`filters.check_${c}`) }))}
        />
      </div>
      <div className="ppl-count" aria-live="polite">{t("count", { count: visible.length })}</div>

      {visible.length === 0 ? (
        <EmptyState icon={<UserCheck />} title={filtered ? t("empty.search") : t(`empty.${tab}`)} />
      ) : (
        <table ref={list} className="adm-table ppl-table ppl-members">
          <caption className="sr-only">{t(`tabs.${tab}`)}</caption>
          <thead>
            <tr>
              <th scope="col">{t("table.reader")}</th>
              <th scope="col">{t("table.type")}</th>
              <th scope="col">{t("table.status")}</th>
              <th scope="col">{t("fields.requested")}</th>
              <th scope="col">{t("fields.validUntil")}</th>
              <th scope="col">{t("table.checked")}</th>
              <th scope="col"><span className="sr-only">{t("table.actions")}</span></th>
            </tr>
          </thead>
          <tbody>
            {visible.map((row) => {
              const state = queueState(row, now);
              const own = row.userId === viewerId;
              const actions = canDecide ? allowedActions({ user_id: row.userId, status: row.status }, viewerId) : [];
              const name = row.name ?? t("noName");
              const type = row.membershipType ?? row.requestedType;
              const hasTerm = row.status === "active" || row.status === "suspended";
              return (
                <tr key={row.userId}>
                  <td className="ppl-cell-who">
                    {canOpenProfile ? (
                      <Link href={`/admin/users/${row.userId}`} className="ppl-name">{name}</Link>
                    ) : (
                      <span className="ppl-name">{name}</span>
                    )}
                    <div className="ppl-mail">{row.institutionalEmail}</div>
                    {row.decidedAt && (
                      <div className="ppl-mail">
                        {t("fields.decided")}: {plainDate(row.decidedAt, locale)}
                        {row.decidedByName ? `, ${row.decidedByName}` : ""}
                      </div>
                    )}
                    {row.internalNote && (
                      <div className="ppl-member-note">{t("fields.note")}: {row.internalNote}</div>
                    )}
                  </td>
                  <td data-label={t("table.type")}>{isMembershipType(type) ? t(`types.${type}`) : "—"}</td>
                  <td data-label={t("table.status")}>
                    <span className={`adm-word ${STATE_CLASS[state]}`}>{t(`state.${state}`)}</span>
                  </td>
                  <td data-label={t("fields.requested")} className="ppl-when">{plainDate(row.createdAt, locale)}</td>
                  <td data-label={t("fields.validUntil")} className="ppl-when">
                    {hasTerm ? (row.validUntil ? plainDate(row.validUntil, locale) : t("openEnded")) : <span className="ppl-quiet">{state === "pending" ? t("notDecided") : "—"}</span>}
                  </td>
                  <td data-label={t("table.checked")}>
                    <span className="ppl-when">{plainDate(row.identityVerifiedAt, locale)}</span>
                    {identityStale(row, now) && <div className="ppl-member-stale">{t("identityStale")}</div>}
                  </td>
                  <td className="ppl-cell-decide">
                    {own && canDecide ? (
                      <div className="ppl-mail">{t("ownMembership")}</div>
                    ) : (
                      <div className="ppl-acts">
                        {actions.map((action) => {
                          const Icon = ACTION_ICON[action];
                          return (
                            <button
                              key={action}
                              type="button"
                              onClick={() => open(row, action)}
                              className={`adm-link ${DANGER_ACTIONS.includes(action) ? "ppl-danger" : ""}`}
                            >
                              <Icon aria-hidden="true" /> {t(`actions.${action}`)}
                            </button>
                          );
                        })}
                      </div>
                    )}
                  </td>
                </tr>
              );
            })}
          </tbody>
        </table>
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
                  <FormSelect
                    name=""
                    label={t("fields.type")}
                    required
                    value={type}
                    onChange={(v) => changeType(v as MembershipType)}
                    disabled={busy}
                    options={MEMBERSHIP_TYPES.map((m) => ({ value: m, label: t(`types.${m}`) }))}
                  />
                  <Field
                    label={t("fields.validUntil")}
                    hint={type === "student" ? t("hints.studentTerm", { date: plainDate(`${latestTermDate("student", now)}T12:00:00+07:00`, locale) }) : t("hints.openEnded")}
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
                <div role="alert" className="af-note af-note--bad">{error}</div>
              )}
            </div>
          )
        }
      />
    </div>
  );
}
