"use client";

// Event investigation. Answers, in order: what was decided, when, to whom,
// about what, why, and — last, because it is for debugging rather than for
// operating — which table the row came from.
//
// Every field is rendered only when it has a value. A drawer of "—" rows reads
// as a broken record; an absent section correctly says "this kind of event does
// not carry that".
//
// Privacy: `actorEmail` arrives already masked for admins without the reveal
// privilege (masked at the server boundary in page.tsx, so the raw value is not
// in the payload at all). The Reveal control is a separate, audited server
// action and is only offered to callers the server said may use it.

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { createPortal } from "react-dom";
import { X } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import type { ActivityEvent } from "@/lib/admin/activity-log-shared";
import { revealReaderContact } from "../actions";
import { StatusWord } from "./logs-ui";
import type { TimeParts } from "./time";

type Revealed = Extract<Awaited<ReturnType<typeof revealReaderContact>>, { ok: true }>;

export default function ActivityDetailDrawer({
  event, canSeePersonal, canOpenUserProfile, onClose, fmt,
}: {
  event: ActivityEvent;
  canSeePersonal: boolean;
  canOpenUserProfile: boolean;
  onClose: () => void;
  fmt: (iso: string) => TimeParts;
}) {
  const t = useTranslations("adminLogs");
  const panelRef = useRef<HTMLDivElement>(null);
  const [copied, setCopied] = useState(false);
  const [resourceCopied, setResourceCopied] = useState(false);
  const [revealed, setRevealed] = useState<Revealed | null>(null);
  const [revealing, setRevealing] = useState(false);
  const time = fmt(event.occurredAt);

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    panelRef.current?.focus();
    document.body.style.overflow = "hidden";
    const onKey = (e: KeyboardEvent) => {
      if (e.key === "Escape") { onClose(); return; }
      if (e.key !== "Tab") return;
      // Keep Tab inside the dialog: a modal you can tab out of leaves the
      // reader operating a page they cannot see.
      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => { document.body.style.overflow = ""; document.removeEventListener("keydown", onKey); previouslyFocused?.focus?.(); };
  }, [onClose]);

  const copyValue = async (value: string, mark: (v: boolean) => void) => {
    try { await navigator.clipboard?.writeText(value); mark(true); setTimeout(() => mark(false), 1600); } catch { /* clipboard unavailable — the id is still selectable */ }
  };
  const copyId = () => copyValue(event.id, setCopied);

  const doReveal = async () => {
    if (!event.userId) return;
    setRevealing(true);
    try {
      const result = await revealReaderContact(event.userId);
      if (result.ok) setRevealed(result);
    } finally {
      setRevealing(false);
    }
  };

  const headline =
    event.eventType === "download"
      ? t(`headline.download_${event.eventStatus}`)
      : t(`headline.${event.eventType}`);

  const hasDecision = event.eventType === "download" || !!event.denialReason || !!event.permissionSource || event.rankAtEvent != null;
  const hasContext = !!event.institutionType || !!event.role || !!event.purpose || !!event.locale;

  return createPortal(
    <div className="slog-panel" onClick={(click) => click.target === click.currentTarget && onClose()}>
      <div ref={panelRef} tabIndex={-1} role="dialog" aria-modal="true" aria-label={t("drawer.title")}>
        <header className="ains-dialog-head">
          <div className="min-w-0">
            <h2 className="ains-h">{headline}</h2>
            <StatusWord status={event.eventStatus}>{t(`status.${event.eventStatus}`)}</StatusWord>
          </div>
          <button type="button" className="adm-act" onClick={onClose} aria-label={t("drawer.close")} title={t("drawer.close")}>
            <X aria-hidden="true" />
          </button>
        </header>

        <div className="slog-body">
          <section>
            <h3>{t("drawer.when")}</h3>
            <p>{time.exact}</p>
            <p className="adm-meta">{time.relative} · Asia/Phnom_Penh</p>
          </section>

          <section>
            <h3>{t("drawer.actor")}</h3>
            {event.isAnon ? (
              <p className="slog-anon">{t("anon")}</p>
            ) : (
              <>
                <div className="slog-who">
                  <Avatar url={event.actorAvatar} name={event.actorName} email={event.actorEmail ?? ""} size={40} />
                  <span>
                    <b>{revealed?.fullName ?? event.actorName ?? t("drawer.notAvailable")}</b>
                    <span className="adm-meta block">{revealed?.email ?? event.actorEmail ?? t("drawer.notAvailable")}</span>
                  </span>
                </div>
                {revealed && (
                  <dl>
                    <Field label={t("drawer.phone")} value={revealed.phone} />
                    <Field label={t("drawer.gender")} value={revealed.gender} />
                    <Field label={t("drawer.faculty")} value={revealed.faculty} />
                    <Field label={t("drawer.country")} value={revealed.country} />
                  </dl>
                )}
                <div className="ains-actions">
                  {canSeePersonal && event.userId && !revealed && (
                    <button type="button" className="adm-btn" onClick={doReveal} disabled={revealing}>
                      {revealing ? t("drawer.revealing") : t("drawer.reveal")}
                    </button>
                  )}
                  {/* The event says what happened; the profile says whether the
                      person was entitled to it. */}
                  {canOpenUserProfile && event.userId && (
                    <Link href={`/admin/users/${event.userId}`} className="adm-link">{t("drawer.openProfile")}</Link>
                  )}
                </div>
                {!canSeePersonal && <p className="adm-meta">{t("drawer.revealHint")}</p>}
              </>
            )}
          </section>

          <section>
            <h3>{t("drawer.resourceInfo")}</h3>
            <p className="adm-title" dir="auto">{event.resourceTitle ?? t("resource.unknown")}</p>
            <p className="adm-meta">{t(`resource.${event.resourceType}`)}</p>
            {event.resourceId && (
              <button type="button" className="sec-code slog-copy" onClick={() => copyValue(event.resourceId as string, setResourceCopied)} aria-label={t("drawer.copyResourceId")}>
                {resourceCopied ? t("drawer.copied") : event.resourceId}
              </button>
            )}
          </section>

          {hasDecision && (
            <section>
              <h3>{t("drawer.decision")}</h3>
              <dl>
                <Field label={t("drawer.statusLabel")} value={t(`status.${event.eventStatus}`)} />
                {event.denialReason && <Field label={t("drawer.permissionReason")} value={t(`reason.${event.denialReason}`)} />}
                {/* A stored value a future writer adds shows as it is stored. */}
                {event.permissionSource && (
                  <Field
                    label={t("drawer.permissionSource")}
                    value={t.has(`permissionSource.${event.permissionSource}`) ? t(`permissionSource.${event.permissionSource}`) : event.permissionSource}
                  />
                )}
                {event.rankAtEvent != null && <Field label={t("drawer.rankAtEvent")} value={`#${event.rankAtEvent}`} />}
              </dl>
            </section>
          )}

          {hasContext && (
            <section>
              <h3>{t("drawer.context")}</h3>
              <dl>
                <Field label={t("drawer.institutionType")} value={event.institutionType} />
                <Field label={t("drawer.role")} value={event.role} />
                <Field label={t("drawer.purpose")} value={event.purpose} />
                <Field label={t("drawer.locale")} value={event.locale} />
              </dl>
            </section>
          )}

          {/* Last, and not in the table: this is how an engineer finds the row. */}
          <section>
            <h3>{t("drawer.system")}</h3>
            <dl>
              <Field label={t("drawer.source")} value={event.source} mono />
              <Field
                label={t("drawer.eventId")}
                value={
                  <button type="button" className="sec-code slog-copy" onClick={copyId} aria-label={t("drawer.copyEventId")}>
                    {copied ? t("drawer.copied") : event.id}
                  </button>
                }
              />
            </dl>
            <span role="status" className="sr-only">{copied || resourceCopied ? t("drawer.copied") : ""}</span>
          </section>
        </div>
      </div>
    </div>,
    document.body,
  );
}

/** Nothing at all when there is no value: see the header comment. */
function Field({ label, value, mono = false }: { label: string; value: React.ReactNode; mono?: boolean }) {
  if (value === null || value === undefined || value === "") return null;
  return (
    <div className="slog-field">
      <dt>{label}</dt>
      <dd className={mono ? "sec-code" : undefined}>{value}</dd>
    </div>
  );
}
