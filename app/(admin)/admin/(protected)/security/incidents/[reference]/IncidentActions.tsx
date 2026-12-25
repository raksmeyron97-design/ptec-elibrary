"use client";

import { useCallback, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import ConfirmDialog from "@/components/admin/kit/ConfirmDialog";
import { TEXTAREA_CLASS, LABEL_CLASS } from "@/components/admin/kit/form";
import { SectionHead } from "@/components/admin/insights/parts";
import { dateTimeFormat, numberFormat } from "@/components/admin/dashboard/formatters";
import {
  acknowledgeIncident,
  blockClient,
  investigateIncident,
  mitigateIncident,
  resolveIncident,
  silenceIncident,
  unsilenceIncident,
} from "../../actions";
import {
  SILENCE_OPTIONS,
  type IncidentStatus,
} from "@/lib/security/incident-policy";
import type { IncidentLinkAction } from "@/lib/security/notify/format";
import { BLOCK_DURATIONS, type BlockDuration } from "@/lib/security/block-policy";
import type { BlockCandidate } from "@/lib/security/blocks";
import { useSecurityError } from "../../_components/useSecurityError";

/**
 * Incident response controls.
 *
 * Every button maps to one server action that re-checks `requireAdmin()`
 * (which enforces MFA), validates the transition against the state machine,
 * and writes an audit row. Nothing here is trusted: the client decides what to
 * OFFER, the server decides what is ALLOWED.
 *
 * Resolving asks for a note. It is optional, but the prompt is deliberate —
 * an incident closed with no word about why is an incident that teaches
 * nothing at the next review.
 *
 * ── Links from an alert (`?action=`) ────────────────────────────────────────
 * The Telegram buttons are plain URLs into this page. `initialAction` opens the
 * matching CONFIRM dialog and does nothing else: a URL can be prefetched,
 * previewed, forwarded or reloaded, so it may never change an incident on its
 * own. The admin's click inside the dialog is the action.
 */
export default function IncidentActions({
  reference,
  status,
  silencedUntil,
  silenced,
  initialAction = null,
  blocking = { enabled: false, candidates: [] },
}: {
  reference: string;
  status: IncidentStatus;
  silencedUntil: string | null;
  /**
   * Resolved on the SERVER, not here. Comparing `silencedUntil` to
   * `Date.now()` during render is an impure read whose result changes between
   * renders; the page is force-dynamic and already renders per request, so the
   * server is both the correct and the stable place to decide this.
   */
  silenced: boolean;
  /** Validated on the server by `readIncidentLinkAction()`. */
  initialAction?: IncidentLinkAction | null;
  /** Today's busiest clients of this incident, by handle. Never a hash. */
  blocking?: { enabled: boolean; candidates: BlockCandidate[] };
}) {
  const t = useTranslations("adminSecurity.response");
  const tStatus = useTranslations("adminSecurity.status");
  const locale = useLocale();
  const say = useSecurityError();
  const router = useRouter();
  const pathname = usePathname();
  const [pending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [resolution, setResolution] = useState("");
  const [showResolve, setShowResolve] = useState(false);

  const [linkAction, setLinkAction] = useState<IncidentLinkAction | null>(initialAction);

  const blockable = blocking.candidates.filter((c) => c.unavailable === null);
  const canBlock = blocking.enabled && blockable.length > 0;
  const [chosenClient, setChosenClient] = useState<number | null>(null);
  const [blockDuration, setBlockDuration] = useState<BlockDuration>("1h");
  // The busiest one unless the operator picked another that is still offered.
  const blockTarget = blockable.find((c) => c.eventId === chosenClient) ?? blockable[0] ?? null;

  // Drop `?action=` as well, so a reload or a shared address bar does not
  // reopen a dialog that was already answered.
  const closeLinkAction = useCallback(() => {
    setLinkAction(null);
    router.replace(pathname, { scroll: false });
  }, [router, pathname]);

  function run(fn: () => Promise<{ success: boolean; error?: string }>, onDone?: () => void) {
    setError(null);
    startTransition(async () => {
      const result = await fn();
      onDone?.();
      if (!result.success) setError(result.error ? say(result.error) : t("failed"));
      else router.refresh();
    });
  }

  const settled = status === "recovered" || status === "closed";
  const canAcknowledge = status === "open" || status === "detected";
  const canSilence = !settled && !silenced;

  /** What to say when a link asks for something this incident cannot do now. */
  function linkNotice(): string | null {
    if (linkAction === "block" && !canBlock) {
      if (!blocking.enabled) return t("notice.blockOff");
      const reason = blocking.candidates[0]?.unavailable;
      return reason ? t("notice.nobody", { reason: say(reason) }) : t("notice.nobodySeen");
    }
    if (linkAction === "acknowledge" && !canAcknowledge) return t("notice.acked", { status: tStatus(status) });
    if (linkAction === "silence" && !canSilence) {
      return settled ? t("notice.settled", { status: tStatus(status) }) : t("notice.silenced");
    }
    return null;
  }
  const notice = linkNotice();

  return (
    <section aria-labelledby="sec-response">
      <ConfirmDialog
        open={linkAction === "acknowledge" && canAcknowledge}
        tone="brand"
        title={t("ackAsk", { reference })}
        description={t("ackBody")}
        confirmLabel={t("acknowledge")}
        busy={pending}
        onCancel={closeLinkAction}
        onConfirm={() => run(() => acknowledgeIncident(reference), closeLinkAction)}
      />
      <ConfirmDialog
        open={linkAction === "silence" && canSilence}
        tone="brand"
        title={t("silenceAsk", { reference })}
        description={t("silenceBody")}
        confirmLabel={t("silenceConfirm")}
        busy={pending}
        onCancel={closeLinkAction}
        onConfirm={() => run(() => silenceIncident(reference, 60), closeLinkAction)}
      />
      <ConfirmDialog
        open={linkAction === "block" && canBlock && blockTarget !== null}
        title={t("blockAsk", { reference })}
        description={
          <BlockChoices
            candidates={blocking.candidates}
            target={blockTarget?.eventId ?? null}
            onTarget={setChosenClient}
            duration={blockDuration}
            onDuration={setBlockDuration}
          />
        }
        hint={t("blockHint")}
        confirmLabel={t("blockConfirm", { handle: blockTarget?.handle ?? "" })}
        busy={pending}
        onCancel={closeLinkAction}
        onConfirm={() => run(() => blockClient(reference, blockTarget!.eventId, blockDuration), closeLinkAction)}
      />
      {notice && (
        <div role="status" className="ains-note sec-notice">
          <p>{notice}</p>
          <button type="button" onClick={closeLinkAction} className="adm-link">
            {t("dismiss")}
          </button>
        </div>
      )}
      <SectionHead id="sec-response" title={t("title")} note={t("note")} />
      {error && (
        <p role="alert" className="ains-note ains-note--bad">
          {error}
        </p>
      )}

      <div className="ains-actions">
        {canAcknowledge && (
          <button type="button" className="adm-btn" onClick={() => run(() => acknowledgeIncident(reference))} disabled={pending}>
            {t("acknowledge")}
          </button>
        )}
        {(status === "acknowledged" || status === "open") && (
          <button type="button" className="adm-btn" onClick={() => run(() => investigateIncident(reference))} disabled={pending}>
            {t("investigate")}
          </button>
        )}
        {(status === "investigating" || status === "acknowledged" || status === "open") && (
          <button type="button" className="adm-btn" onClick={() => run(() => mitigateIncident(reference))} disabled={pending}>
            {t("mitigate")}
          </button>
        )}
        {canBlock && (
          <button type="button" className="adm-btn sec-danger" onClick={() => setLinkAction("block")} disabled={pending}>
            {t("block")}
          </button>
        )}
        {status !== "closed" && (
          <button
            type="button"
            className="adm-btn adm-btn--main"
            aria-expanded={showResolve}
            onClick={() => setShowResolve((now) => !now)}
            disabled={pending}
          >
            {t("close")}
          </button>
        )}
      </div>

      {showResolve && status !== "closed" && (
        <div className="sec-close">
          <label htmlFor="resolution" className={LABEL_CLASS}>
            {t("closeLabel")}
          </label>
          <textarea
            id="resolution"
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            maxLength={500}
            rows={4}
            className={TEXTAREA_CLASS}
            placeholder={t("closeExample")}
          />
          <div className="ains-actions">
            <button type="button" className="adm-link" onClick={() => setShowResolve(false)} disabled={pending}>
              {t("cancel")}
            </button>
            <button
              type="button"
              className="adm-btn adm-btn--main"
              onClick={() => run(() => resolveIncident(reference, resolution))}
              disabled={pending}
            >
              {t("closeConfirm")}
            </button>
          </div>
        </div>
      )}

      {/* Silencing is separate from the lifecycle: it stops notifications
          while somebody works the problem, and changes nothing about
          detection or recording. */}
      {!settled && (
        <div className="sec-alerts">
          <h3 className="sec-h3">{t("alerts")}</h3>
          <p className="adm-meta">
            {silenced
              ? t("silencedUntil", {
                  when: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" }).format(
                    new Date(silencedUntil!),
                  ),
                })
              : t("pauseFor")}
          </p>
          <div className="ains-actions">
            {silenced ? (
              <button type="button" className="adm-link" onClick={() => run(() => unsilenceIncident(reference))} disabled={pending}>
                {t("unsilence")}
              </button>
            ) : (
              SILENCE_OPTIONS.map(({ minutes }) => (
                <button
                  key={minutes}
                  type="button"
                  className="adm-link"
                  onClick={() => run(() => silenceIncident(reference, minutes))}
                  disabled={pending}
                >
                  {t("hours", { count: minutes / 60 })}
                </button>
              ))
            )}
          </div>
        </div>
      )}
    </section>
  );
}

/** Which client, and for how long. Plain radios: two questions, one answer each. */
function BlockChoices({
  candidates,
  target,
  onTarget,
  duration,
  onDuration,
}: {
  candidates: BlockCandidate[];
  target: number | null;
  onTarget: (eventId: number) => void;
  duration: BlockDuration;
  onDuration: (duration: BlockDuration) => void;
}) {
  const t = useTranslations("adminSecurity.response");
  const say = useSecurityError();
  const nf = numberFormat(useLocale());
  return (
    <div className="sec-choices">
      <p>{t("blockBody")}</p>
      <fieldset>
        <legend>{t("client")}</legend>
        {candidates.map((client) => (
          <label key={client.eventId}>
            <input
              type="radio"
              name="block-client"
              checked={client.eventId === target}
              disabled={client.unavailable !== null}
              onChange={() => onTarget(client.eventId)}
            />
            <span>
              <b>{client.handle}</b>{" "}
              {[t("eventsToday", { count: nf.format(client.events) }), client.uaFamily, client.country].filter(Boolean).join(" · ")}
              {client.unavailable && <small>{say(client.unavailable)}</small>}
            </span>
          </label>
        ))}
      </fieldset>
      <fieldset>
        <legend>{t("duration")}</legend>
        {BLOCK_DURATIONS.map((option) => (
          <label key={option.id}>
            <input type="radio" name="block-duration" checked={option.id === duration} onChange={() => onDuration(option.id)} />
            <span>{option.minutes === null ? t("restOfDay") : t("hours", { count: option.minutes / 60 })}</span>
          </label>
        ))}
        <p className="adm-meta">{t("blockEnds")}</p>
      </fieldset>
    </div>
  );
}
