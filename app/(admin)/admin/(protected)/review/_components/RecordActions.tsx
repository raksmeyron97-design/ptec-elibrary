"use client";

import { useId } from "react";
import { useTranslations } from "next-intl";
import { Archive, CalendarX, Check, CheckCheck, Play, Send, Undo2 } from "lucide-react";
import type { ReviewItem } from "@/app/actions/review";
import { canActorTransition, canActorVerifyInPlace, type CanonicalStatus } from "@/lib/content-status";
import { useMissingFields, type Viewer } from "./record-info";

/**
 * What can be done with the open record, always in reach at the foot of the
 * page. Which buttons exist depends on where the record is in the workflow.
 */
export default function RecordActions({
  item,
  live,
  viewer,
  busy,
  onMove,
  onVerify,
  onRequestChanges,
}: {
  item: ReviewItem;
  /** Already published, metadata never checked. */
  live: boolean;
  viewer: Viewer;
  busy: boolean;
  onMove: (to: CanonicalStatus) => void;
  onVerify: () => void;
  onRequestChanges: () => void;
}) {
  const t = useTranslations("adminReview");
  const whyId = useId();
  const missing = useMissingFields(item);
  const { status } = item;

  // The server refuses these too. Saying so first saves a press that only fails.
  const isOwnContent = item.createdBy?.id === viewer.id;
  const { allowed } = live
    ? canActorVerifyInPlace({ role: viewer.role, isOwnContent })
    : canActorTransition({ role: viewer.role, from: status, to: "published", isOwnContent });
  // These two only go back to review: nothing in their bar verifies.
  const waitsForEditor = status === "imported" || status === "changes_requested";
  const why = waitsForEditor
    ? null
    : !allowed
      ? t(isOwnContent ? "record.ownRecord" : "record.reviewersOnly")
      : live && missing
        ? t("verifyBlocked", { fields: missing })
        : null;

  const guarded = { disabled: busy || why !== null, "aria-describedby": why ? whyId : undefined };
  const request = (label: string) => (
    <button type="button" className="adm-link" disabled={busy} onClick={onRequestChanges} aria-haspopup="dialog">
      <Undo2 aria-hidden="true" />
      {label}
    </button>
  );
  const publish = (label: string) => (
    <button type="button" className="adm-btn adm-btn--main" onClick={() => onMove("published")} {...guarded}>
      <Check aria-hidden="true" />
      {label}
    </button>
  );
  const toReview = (label: string) => (
    <button type="button" className="adm-btn adm-btn--main" disabled={busy} onClick={() => onMove("needs_review")}>
      <Send aria-hidden="true" />
      {label}
    </button>
  );
  const quiet = (Icon: typeof Archive, label: string, to: CanonicalStatus) => (
    <button type="button" className="adm-link" disabled={busy} onClick={() => onMove(to)}>
      <Icon aria-hidden="true" />
      {label}
    </button>
  );

  const inReview = status === "needs_review" || status === "in_review";

  return (
    <div className="adm-bar rev-bar">
      {why && (
        <p id={whyId} className="rev-bad">
          {why}
        </p>
      )}
      <div className="rev-soft">
        {live && request(t("actions.unpublishRequestChanges"))}
        {!live && inReview && request(t("actions.requestChanges"))}
        {!live && status === "needs_review" && quiet(Play, t("actions.startReview"), "in_review")}
        {!live && status === "changes_requested" && quiet(Archive, t("actions.archive"), "archived")}
        {!live && status === "scheduled" && allowed && quiet(CalendarX, t("actions.cancelSchedule"), "verified")}
      </div>
      <div className="rev-main">
        {live && (
          <button type="button" className="adm-btn adm-btn--main" onClick={onVerify} {...guarded}>
            <CheckCheck aria-hidden="true" />
            {t("actions.verifyMetadata")}
          </button>
        )}
        {!live && inReview && (
          <>
            <button type="button" className="adm-btn" onClick={() => onMove("verified")} {...guarded}>
              <CheckCheck aria-hidden="true" />
              {t("actions.verifyOnly")}
            </button>
            {publish(t("actions.approvePublish"))}
          </>
        )}
        {!live && status === "imported" && toReview(t("actions.submitReview"))}
        {!live && status === "changes_requested" && toReview(t("actions.resubmit"))}
        {!live && (status === "verified" || status === "scheduled") && publish(t("actions.publishNow"))}
      </div>
    </div>
  );
}
