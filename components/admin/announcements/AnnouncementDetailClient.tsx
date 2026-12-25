"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { Archive, CalendarX, Copy, PauseCircle, Pencil, RotateCcw, ThumbsDown, ThumbsUp } from "lucide-react";
import Popup from "@/components/admin/content/Popup";
import { day } from "@/components/admin/content/dates";
import { useReturnFocus } from "@/components/admin/ebooks/useReturnFocus";
import { useToast, ConfirmDialog } from "@/components/admin/kit";
import { BTN_DANGER, BTN_QUIET, Field, FormShell } from "@/components/admin/kit/form";
import { normalizeStatus } from "@/lib/admin/announcements/shared";
import { availableActions } from "@/lib/admin/announcements/state-machine";
import type { AnnouncementDetail } from "@/lib/admin/announcements/query";
import {
  approveAnnouncement,
  rejectAnnouncement,
  cancelScheduledAnnouncement,
  pauseAnnouncement,
  archiveAnnouncement,
  duplicateAnnouncement,
  resendFailedDeliveriesAction,
} from "@/app/(admin)/admin/(protected)/announcements/actions";
import AnnouncementReport from "./AnnouncementReport";


export default function AnnouncementDetailClient({ detail, canWrite, canPush }: { detail: AnnouncementDetail; canWrite: boolean; canPush: boolean }) {
  const t = useTranslations("adminAnnouncements.detail");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [rejectOpen, setRejectOpen] = useState(false);
  const [rejectReason, setRejectReason] = useState("");
  const [archiveConfirmOpen, setArchiveConfirmOpen] = useState(false);
  useReturnFocus(archiveConfirmOpen);

  const row = detail.row;
  const status = normalizeStatus(row.status);
  const actions = availableActions(status);

  async function run(fn: () => Promise<unknown>, successKey = "toasts.updated") {
    setBusy(true);
    try {
      await fn();
      toast.success(t(successKey));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("toasts.failed"));
    } finally {
      setBusy(false);
    }
  }

  /** Says how many are tried again, instead of a plain "done". */
  async function resend() {
    setBusy(true);
    try {
      const { queued } = await resendFailedDeliveriesAction(row.id);
      toast.info(t("toasts.retryQueued", { count: queued }));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("toasts.failed"));
    } finally {
      setBusy(false);
    }
  }

  const failed = detail.jobs[0]?.failed ?? 0;
  const title = (locale === "km" && row.title_km) || row.title_en;

  return (
    <FormShell
      backHref="/admin/announcements"
      backLabel={t("back")}
      title={title}
      description={row.updated_at ? t("changed", { date: day(row.updated_at, locale) }) : undefined}
    >
      <div className="ct-page">
        {(canWrite || canPush) && (
          <div className="ct-do">
            {canWrite && actions.includes("approve") && (
              <button type="button" className="adm-btn adm-btn--main" disabled={busy} onClick={() => run(() => approveAnnouncement(row.id), "toasts.approved")}>
                <ThumbsUp aria-hidden="true" /> {t("approve")}
              </button>
            )}
            {canWrite && actions.includes("reject") && (
              <button type="button" className="adm-btn" disabled={busy} onClick={() => { setRejectOpen(true); setRejectReason(""); }}>
                <ThumbsDown aria-hidden="true" /> {t("reject")}
              </button>
            )}
            {canWrite && actions.includes("edit") && (
              <Link href={`/admin/announcements/${row.id}/edit`} className={`adm-btn ${actions.includes("approve") ? "" : "adm-btn--main"}`}>
                <Pencil aria-hidden="true" /> {t("edit")}
              </Link>
            )}
            {canPush && actions.includes("resendFailed") && failed > 0 && (
              <button type="button" className="adm-btn" disabled={busy} onClick={resend}>
                <RotateCcw aria-hidden="true" /> {t("resendFailed")}
              </button>
            )}
            {canWrite && actions.includes("cancelSchedule") && (
              <button type="button" className="adm-btn" disabled={busy} onClick={() => run(() => cancelScheduledAnnouncement(row.id), "toasts.cancelled")}>
                <CalendarX aria-hidden="true" /> {t("cancelSchedule")}
              </button>
            )}
            {canWrite && actions.includes("pause") && (
              <button type="button" className="adm-btn" disabled={busy} onClick={() => run(() => pauseAnnouncement(row.id), "toasts.paused")}>
                <PauseCircle aria-hidden="true" /> {t("pause")}
              </button>
            )}
            {canWrite && (
              <button
                type="button"
                className="adm-link"
                disabled={busy}
                onClick={() => run(async () => { const { id } = await duplicateAnnouncement(row.id); router.push(`/admin/announcements/${id}/edit`); })}
              >
                <Copy aria-hidden="true" /> {t("duplicate")}
              </button>
            )}
            {canWrite && actions.includes("archive") && (
              <button type="button" className="adm-link" disabled={busy} onClick={() => setArchiveConfirmOpen(true)}>
                <Archive aria-hidden="true" /> {t("archive")}
              </button>
            )}
          </div>
        )}
        <AnnouncementReport detail={detail} />
      </div>

      <Popup
        open={rejectOpen}
        onClose={() => setRejectOpen(false)}
        title={t("rejectTitle")}
        size="s"
        foot={
          <>
            <button type="button" className={BTN_QUIET} onClick={() => setRejectOpen(false)}>{t("cancel")}</button>
            <button
              type="button"
              className={BTN_DANGER}
              onClick={() => {
                setRejectOpen(false);
                run(() => rejectAnnouncement(row.id, rejectReason), "toasts.rejected");
              }}
            >
              {t("rejectConfirm")}
            </button>
          </>
        }
      >
        <Field label={t("rejectReasonLabel")}>
          {(p) => <textarea {...p} rows={3} value={rejectReason} data-autofocus onChange={(e) => setRejectReason(e.target.value)} />}
        </Field>
      </Popup>

      <ConfirmDialog
        open={archiveConfirmOpen}
        tone="brand"
        title={t("archiveConfirmTitle")}
        description={t("archiveConfirmDescription")}
        confirmLabel={t("archive")}
        busy={busy}
        onCancel={() => setArchiveConfirmOpen(false)}
        onConfirm={() => { setArchiveConfirmOpen(false); run(() => archiveAnnouncement(row.id), "toasts.archived"); }}
      />
    </FormShell>
  );
}
