"use client";

import { useCallback, useState, useTransition } from "react";
import { usePathname, useRouter } from "next/navigation";
import ConfirmDialog from "@/components/admin/kit/ConfirmDialog";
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
      if (!result.success) setError(result.error ?? "Action failed");
      else router.refresh();
    });
  }

  const settled = status === "recovered" || status === "closed";
  const canAcknowledge = status === "open" || status === "detected";
  const canSilence = !settled && !silenced;
  const notice = linkNotice(linkAction, {
    canAcknowledge,
    canSilence,
    canBlock,
    blockingEnabled: blocking.enabled,
    onlyCandidateReason: blocking.candidates[0]?.unavailable ?? null,
    settled,
    status,
  });

  return (
    <div className="rounded-xl border border-divider bg-bg-surface p-5">
      <ConfirmDialog
        open={linkAction === "acknowledge" && canAcknowledge}
        tone="brand"
        title={`Acknowledge ${reference}?`}
        description="This records that you are looking at it. Detection and recording continue."
        confirmLabel="Acknowledge"
        busy={pending}
        onCancel={closeLinkAction}
        onConfirm={() => run(() => acknowledgeIncident(reference), closeLinkAction)}
      />
      <ConfirmDialog
        open={linkAction === "silence" && canSilence}
        tone="brand"
        title={`Silence ${reference} for 1 hour?`}
        description="Telegram messages about this incident pause for one hour, including an escalation. Detection and recording continue."
        confirmLabel="Silence 1 hour"
        busy={pending}
        onCancel={closeLinkAction}
        onConfirm={() => run(() => silenceIncident(reference, 60), closeLinkAction)}
      />
      <ConfirmDialog
        open={linkAction === "block" && canBlock && blockTarget !== null}
        title={`Block a client from ${reference}?`}
        description={
          <BlockChoices
            candidates={blocking.candidates}
            target={blockTarget?.eventId ?? null}
            onTarget={setChosenClient}
            duration={blockDuration}
            onDuration={setBlockDuration}
          />
        }
        hint="People who share one connection share one handle: blocking a campus or a household blocks everyone on it. You can remove the block at any time on the Security page."
        confirmLabel={`Block ${blockTarget?.handle ?? "client"}`}
        busy={pending}
        onCancel={closeLinkAction}
        onConfirm={() =>
          run(() => blockClient(reference, blockTarget!.eventId, blockDuration), closeLinkAction)
        }
      />
      {notice && (
        <div
          role="status"
          className="mb-3 flex items-start justify-between gap-3 rounded-lg border border-divider bg-paper px-3 py-2 text-xs text-text-body"
        >
          <p>{notice}</p>
          <button
            type="button"
            onClick={closeLinkAction}
            className="focus-field shrink-0 font-medium text-brand hover:underline"
          >
            Dismiss
          </button>
        </div>
      )}
      <h2 className="mb-1 text-sm font-semibold text-text-heading">Response</h2>
      <p className="mb-3 text-xs text-text-muted">
        Actions are recorded in the admin audit log and appear in the history below.
      </p>

      {error && (
        <p role="alert" className="mb-3 rounded-lg bg-danger/10 px-3 py-2 text-xs text-danger">
          {error}
        </p>
      )}

      <div className="flex flex-wrap gap-2">
        {canAcknowledge ? (
          <ActionButton onClick={() => run(() => acknowledgeIncident(reference))} disabled={pending}>
            Acknowledge
          </ActionButton>
        ) : null}

        {(status === "acknowledged" || status === "open") && (
          <ActionButton onClick={() => run(() => investigateIncident(reference))} disabled={pending}>
            Start investigating
          </ActionButton>
        )}

        {(status === "investigating" || status === "acknowledged" || status === "open") && (
          <ActionButton onClick={() => run(() => mitigateIncident(reference))} disabled={pending}>
            Mitigating
          </ActionButton>
        )}

        {canBlock && (
          <ActionButton onClick={() => setLinkAction("block")} disabled={pending}>
            Block client…
          </ActionButton>
        )}

        {status !== "closed" && (
          <ActionButton onClick={() => setShowResolve((v) => !v)} disabled={pending} primary>
            Close incident
          </ActionButton>
        )}
      </div>

      {showResolve && status !== "closed" && (
        <div className="mt-3 rounded-lg border border-divider p-3">
          <label htmlFor="resolution" className="block text-xs font-medium text-text-heading">
            What happened, and what was done? (optional, 500 characters)
          </label>
          <textarea
            id="resolution"
            value={resolution}
            onChange={(e) => setResolution(e.target.value)}
            maxLength={500}
            rows={3}
            className="focus-field mt-1 w-full rounded-lg border border-divider bg-bg-app p-2 text-sm text-text-body"
            placeholder="e.g. Confirmed with the account holder — they were locked out and reset their own password."
          />
          <div className="mt-2 flex gap-2">
            <ActionButton
              onClick={() => run(() => resolveIncident(reference, resolution))}
              disabled={pending}
              primary
            >
              Confirm close
            </ActionButton>
            <ActionButton onClick={() => setShowResolve(false)} disabled={pending}>
              Cancel
            </ActionButton>
          </div>
        </div>
      )}

      {/* Silencing is separate from the lifecycle: it stops notifications
          while somebody works the problem, and changes nothing about
          detection or recording. */}
      {!settled && (
        <div className="mt-4 border-t border-divider pt-3">
          <p className="text-xs font-medium text-text-heading">Notifications</p>
          {silenced ? (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-xs text-text-muted">
                Silenced until{" "}
                {new Intl.DateTimeFormat("en-GB", {
                  timeZone: "Asia/Phnom_Penh",
                  dateStyle: "short",
                  timeStyle: "short",
                }).format(new Date(silencedUntil!))}
                . Detection and recording continue.
              </p>
              <ActionButton onClick={() => run(() => unsilenceIncident(reference))} disabled={pending}>
                Un-silence
              </ActionButton>
            </div>
          ) : (
            <div className="mt-1 flex flex-wrap items-center gap-2">
              <p className="text-xs text-text-muted">Pause alerts for:</p>
              {SILENCE_OPTIONS.map((opt) => (
                <ActionButton
                  key={opt.minutes}
                  onClick={() => run(() => silenceIncident(reference, opt.minutes))}
                  disabled={pending}
                >
                  {opt.label}
                </ActionButton>
              ))}
            </div>
          )}
        </div>
      )}
    </div>
  );
}

/** What to say when a link asks for something this incident cannot do now. */
function linkNotice(
  action: IncidentLinkAction | null,
  s: {
    canAcknowledge: boolean;
    canSilence: boolean;
    canBlock: boolean;
    blockingEnabled: boolean;
    onlyCandidateReason: string | null;
    settled: boolean;
    status: IncidentStatus;
  },
): string | null {
  if (action === "block" && !s.canBlock) {
    if (!s.blockingEnabled) return "Client blocking is turned off on this server. Nothing was changed.";
    return s.onlyCandidateReason
      ? `There is nobody to block. ${s.onlyCandidateReason}`
      : "There is nobody to block: this incident has no client seen since 07:00 today, when client handles change.";
  }
  if (action === "acknowledge" && !s.canAcknowledge) {
    return `This incident is already "${s.status}", so there is nothing to acknowledge.`;
  }
  if (action === "silence" && !s.canSilence) {
    return s.settled
      ? `This incident is already "${s.status}", so there is nothing to silence.`
      : "Alerts for this incident are already silenced.";
  }
  return null;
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
  return (
    <div className="space-y-4">
      <p>Its requests to search, files, downloads and public sign-in are refused. Detection continues.</p>
      <fieldset>
        <legend className="text-xs font-semibold text-text-heading">Client</legend>
        <div className="mt-1 space-y-1">
          {candidates.map((c) => (
            <label key={c.eventId} className="flex items-start gap-2 text-sm">
              <input
                type="radio"
                name="block-client"
                className="mt-1"
                checked={c.eventId === target}
                disabled={c.unavailable !== null}
                onChange={() => onTarget(c.eventId)}
              />
              <span className={c.unavailable ? "text-text-muted" : undefined}>
                <span className="font-mono">{c.handle}</span>{" "}
                {[`${c.events.toLocaleString("en-US")} events today`, c.uaFamily, c.country].filter(Boolean).join(" · ")}
                {c.unavailable && <span className="block text-xs">{c.unavailable}</span>}
              </span>
            </label>
          ))}
        </div>
      </fieldset>
      <fieldset>
        <legend className="text-xs font-semibold text-text-heading">For</legend>
        <div className="mt-1 space-y-1">
          {BLOCK_DURATIONS.map((d) => (
            <label key={d.id} className="flex items-center gap-2 text-sm">
              <input
                type="radio"
                name="block-duration"
                checked={d.id === duration}
                onChange={() => onDuration(d.id)}
              />
              {d.label}
            </label>
          ))}
        </div>
        <p className="mt-1 text-xs text-text-muted">
          Every block ends by 07:00 Phnom Penh time, because client handles change then.
        </p>
      </fieldset>
    </div>
  );
}

function ActionButton({
  onClick,
  disabled,
  primary,
  children,
}: {
  onClick: () => void;
  disabled?: boolean;
  primary?: boolean;
  children: React.ReactNode;
}) {
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      className={`focus-field rounded-lg px-3 py-1.5 text-xs font-medium disabled:opacity-50 ${
        primary
          ? "bg-brand text-white hover:bg-brand/90"
          : "border border-divider text-text-body hover:border-brand/40"
      }`}
    >
      {children}
    </button>
  );
}
