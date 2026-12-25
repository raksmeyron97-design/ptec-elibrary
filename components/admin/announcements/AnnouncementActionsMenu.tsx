"use client";

import { useTranslations } from "next-intl";
import { Archive, CalendarX, Copy, Eye, FileText, PauseCircle, Pencil, RotateCcw, Send, ThumbsUp, Trash2 } from "lucide-react";
import ActionMenu from "@/components/admin/content/ActionMenu";
import { availableActions } from "@/lib/admin/announcements/state-machine";
import type { AnnouncementListRow } from "@/lib/admin/announcements/shared";

export type AnnouncementRowActions = {
  onPreview: (row: AnnouncementListRow) => void;
  onRequestApproval: (id: string) => void;
  onCancelSchedule: (id: string) => void;
  onPause: (id: string) => void;
  onArchive: (id: string) => void;
  onDuplicate: (id: string) => void;
  onResendFailed: (id: string) => void;
  onDeleteRequest: (id: string, name: string) => void;
};

/** What can be done with one announcement; its status decides. */
export default function AnnouncementActionsMenu({ row, busy, actions }: { row: AnnouncementListRow; busy: boolean; actions: AnnouncementRowActions }) {
  const t = useTranslations("adminAnnouncements.actions");
  const can = (action: string) => availableActions(row.status).includes(action);
  const page = `/admin/announcements/${row.id}`;

  return (
    <ActionMenu
      label={t("menuFor", { name: row.internalName })}
      busy={busy}
      groups={[
        [
          can("edit") && { key: "edit", label: t("edit"), icon: Pencil, href: `${page}/edit` },
          { key: "preview", label: t("preview"), icon: Eye, run: () => actions.onPreview(row) },
          { key: "view", label: t("view"), icon: FileText, href: page },
          can("duplicate") && { key: "duplicate", label: t("duplicate"), icon: Copy, run: () => actions.onDuplicate(row.id) },
        ],
        [
          (can("publish") || can("schedule")) && { key: "publish", label: t("reviewAndPublish"), icon: Send, href: `${page}/edit?step=review` },
          can("requestApproval") && { key: "ask", label: t("requestApproval"), icon: ThumbsUp, run: () => actions.onRequestApproval(row.id) },
          (can("approve") || can("reject")) && { key: "approve", label: t("reviewApproval"), icon: ThumbsUp, href: page },
          can("cancelSchedule") && { key: "cancel", label: t("cancelSchedule"), icon: CalendarX, run: () => actions.onCancelSchedule(row.id) },
          can("resendFailed") && { key: "resend", label: t("resendFailed"), icon: RotateCcw, run: () => actions.onResendFailed(row.id) },
          can("pause") && { key: "pause", label: t("pause"), icon: PauseCircle, run: () => actions.onPause(row.id) },
          can("archive") && { key: "archive", label: t("archive"), icon: Archive, run: () => actions.onArchive(row.id) },
        ],
        [can("delete") && { key: "delete", label: t("delete"), icon: Trash2, danger: true, run: () => actions.onDeleteRequest(row.id, row.internalName) }],
      ]}
    />
  );
}
