"use client";

import { useState } from "react";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { ChevronLeft, ExternalLink, Pencil, ShieldCheck } from "lucide-react";
import {
  assignReviewer,
  claimReviewItem,
  transitionContent,
  verifyReviewItem,
  type ReviewItem,
  type ReviewPerson,
} from "@/app/actions/review";
import type { CanonicalStatus } from "@/lib/content-status";
import { claimedByAnother, isPendingView, type QueueTab } from "@/lib/review/queues";
import { useToast } from "@/components/admin/kit";
import DashCover from "@/components/admin/dashboard/DashCover";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import MetadataChecklist from "./MetadataChecklist";
import RecordActions from "./RecordActions";
import RecordFile from "./RecordFile";
import RequestChangesDialog from "./RequestChangesDialog";
import ReviewerField from "./ReviewerField";
import VersionHistory from "./VersionHistory";
import { hasAuthor, statusWord, useLanguageName, type Viewer } from "./record-info";

/** The open record: what it is, what is wrong with it, and what to do with it. */
export default function ReviewRecord({
  item,
  tab,
  reviewers,
  viewer,
  onChanged,
  onBack,
  mayAct,
}: {
  item: ReviewItem;
  tab: QueueTab;
  reviewers: ReviewPerson[];
  viewer: Viewer;
  onChanged: (item: ReviewItem, change: Partial<ReviewItem> | "left") => void;
  onBack: () => void;
  /** False for a moment after another record left and this one took its place. */
  mayAct: () => boolean;
}) {
  const t = useTranslations("adminReview");
  const locale = useLocale();
  const languageName = useLanguageName();
  const toast = useToast();
  const [busy, setBusy] = useState(false);
  const [asking, setAsking] = useState(false);

  // This record's collection decides, not the page's.
  const can = viewer.can[item.type];
  const live = !isPendingView(tab);
  const claimedBy = claimedByAnother(item, viewer.id);
  const date = (iso: string) =>
    dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(new Date(iso));
  const about = [
    item.type === "book" ? t("typeBook") : t("typeThesis"),
    item.facts.category ?? item.facts.department,
    item.facts.year,
    languageName(item.facts.language),
  ].filter(Boolean);

  /** Runs one server action, says how it went, and answers whether it worked. */
  async function run(action: () => Promise<{ success: true } | { error: string }>, done: string): Promise<boolean> {
    if (busy || !mayAct()) return false;
    const pressed = document.activeElement as HTMLElement | null;
    setBusy(true);
    let failure: string | null = null;
    try {
      const res = await action();
      if ("error" in res) failure = res.error || t("toasts.failed");
    } catch {
      failure = t("toasts.failed");
    }
    setBusy(false);
    if (failure) {
      toast.error(failure);
      // The button was off while it worked, which drops the focus.
      requestAnimationFrame(() => pressed?.isConnected && pressed.focus());
    } else toast.success(done);
    return !failure;
  }

  async function moveTo(status: CanonicalStatus, opts?: { note: string; reasons: string[] }) {
    if (!(await run(() => transitionContent(item.type, item.id, status, opts), t("toasts.updated")))) return;
    setAsking(false);
    // The published-without-review tab holds exactly "published and never
    // verified", so any move takes the record out of it.
    onChanged(item, live ? "left" : { status });
  }

  async function verify() {
    if (await run(() => verifyReviewItem(item.type, item.id), t("toasts.verified"))) onChanged(item, "left");
  }

  async function assign(id: string) {
    const ok = await run(() => assignReviewer(item.type, item.id, id || null), t("toasts.reviewerUpdated"));
    if (ok) onChanged(item, { assignedReviewer: reviewers.find((r) => r.id === id) ?? null });
    return ok;
  }

  async function takeOver() {
    if (await run(() => claimReviewItem(item.type, item.id), t("toasts.takenOver"))) {
      onChanged(item, { assignedReviewer: reviewers.find((r) => r.id === viewer.id) ?? { id: viewer.id, name: t("you") } });
    }
  }

  return (
    <div className="adm-swap">
      <button type="button" className="adm-link rev-back" onClick={onBack}>
        <ChevronLeft aria-hidden="true" />
        {t("record.back")}
      </button>

      <header className="rev-head">
        <DashCover coverUrl={item.coverUrl} seed={item.id} category={item.facts.category} />
        <div>
          {/* Focus comes here when another record opens; it is not a tab stop. */}
          <h2 tabIndex={-1}>{item.title}</h2>
          <p>{hasAuthor(item) ? t("by", { author: item.author }) : t("record.unknownAuthor")}</p>
          <p className="adm-meta">{about.join(" · ")}</p>
          <p className="adm-meta">
            {item.createdBy
              ? `${t("addedBy", { name: item.createdBy.name })}${item.createdBy.id === viewer.id ? ` ${t("you")}` : ""} · ${date(item.createdAt)}`
              : t("addedOn", { date: date(item.createdAt) })}
          </p>
          <div className="rev-links">
            {/* The edit form needs write; a read-only viewer would only meet a refusal. */}
            {can.write && (
              <Link href={item.editUrl} className="adm-link">
                <Pencil aria-hidden="true" />
                {t("actions.edit")}
              </Link>
            )}
            {item.previewUrl && (
              <a href={item.previewUrl} target="_blank" rel="noreferrer" className="adm-link">
                {t("actions.preview")}
                <ExternalLink aria-hidden="true" />
              </a>
            )}
          </div>
        </div>
      </header>

      <div className="rev-facts">
        <div>
          <span className="adm-meta">{t("record.status")}</span>
          <span className={statusWord(item.status)}>{t(`status.${item.status}`)}</span>
        </div>
        <div>
          <span className="adm-meta">{t("record.quality")}</span>
          <strong>{t("record.qualityValue", { score: item.quality.score, grade: item.quality.grade })}</strong>
        </div>
        <ReviewerField item={item} reviewers={reviewers} canAssign={can.assign} onAssign={assign} />
      </div>

      {/* A verification is worth what the name on it is worth, so the name travels with it. */}
      {item.verifiedAt && (
        <p className="rev-note">
          <ShieldCheck aria-hidden="true" />
          {item.verifiedBy
            ? t("verifiedProvenance", { name: item.verifiedBy.name, date: date(item.verifiedAt) })
            : t("verifiedProvenanceUnknown", { date: date(item.verifiedAt) })}
        </p>
      )}
      {/* Advice, never a lock: see claimedByAnother(). */}
      {claimedBy && (
        <div className="rev-note">
          <span>{t("claimedBy", { name: claimedBy.name })}</span>
          {can.assign && (
            <button type="button" className="adm-link" disabled={busy} onClick={takeOver}>
              {t("actions.takeOver")}
            </button>
          )}
        </div>
      )}
      {item.reviewNote && (
        <p className="rev-note">
          <span>
            <strong>{t("reviewerNote")}</strong> {item.reviewNote}
          </span>
        </p>
      )}

      <MetadataChecklist item={item} />
      <RecordFile item={item} />

      <section className="rev-part">
        <h3>{t("details.citation")}</h3>
        <p className="rev-citation">{item.citationPreview}</p>
        {!item.verifiedAt && <p className="adm-meta">{t("details.unverifiedNote")}</p>}
      </section>

      <VersionHistory item={item} canRestore={viewer.canRestore && can.write} />

      {/* One gate: without write there is no bar at all, not a row of dead buttons. */}
      {can.write && (
        <>
          <RecordActions
            item={item}
            live={live}
            viewer={viewer}
            busy={busy}
            onMove={moveTo}
            onVerify={verify}
            onRequestChanges={() => mayAct() && setAsking(true)}
          />
          <RequestChangesDialog
            open={asking}
            title={live ? t("actions.unpublishRequestChanges") : t("actions.requestChanges")}
            record={item.title}
            sendLabel={live ? t("noteBox.sendUnpublish") : t("noteBox.send")}
            busy={busy}
            onClose={() => setAsking(false)}
            onSend={(note, reasons) => moveTo(live ? "draft" : "changes_requested", { note, reasons })}
          />
        </>
      )}
    </div>
  );
}
