"use client";

import { useTranslations } from "next-intl";
import {
  Archive,
  ArchiveRestore,
  CheckCircle2,
  ClipboardCheck,
  Copy,
  Download,
  Eye,
  Link2,
  Pencil,
  ShieldCheck,
  ShieldOff,
  Trash2,
  XCircle,
} from "lucide-react";
import ActionMenu from "@/components/admin/content/ActionMenu";
import { useToast } from "@/components/admin/kit";
import { thesisHref } from "@/lib/theses";
import type { ThesisListRow } from "@/lib/admin/theses-shared";

export type ThesisRowActions = {
  onDetails: (thesis: ThesisListRow) => void;
  onPublish: (id: string) => void;
  onUnpublish: (id: string) => void;
  onArchive: (id: string) => void;
  onUnarchive: (id: string) => void;
  onDuplicate: (id: string) => void;
  onSubmitForReview: (id: string) => void;
  onVerify: (id: string) => void;
  onUnverify: (id: string) => void;
  onDeleteRequest: (id: string, title: string) => void;
};

/** Everything that can be done with one thesis. Edit and View are also in the row. */
export default function ThesisActionsMenu({ thesis, busy, actions }: { thesis: ThesisListRow; busy: boolean; actions: ThesisRowActions }) {
  const t = useTranslations("adminTheses.actions");
  const toast = useToast();
  const { id } = thesis;
  const live = thesis.status === "published";
  const verified = Boolean(thesis.verifiedAt);

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}${thesisHref(thesis)}`);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("linkCopyFailed"));
    }
  }

  return (
    <ActionMenu
      label={t("menuFor", { title: thesis.title })}
      busy={busy}
      groups={[
        [
          live && { key: "view", label: t("viewPublic"), icon: Eye, href: thesisHref(thesis), newTab: true },
          { key: "edit", label: t("edit"), icon: Pencil, href: `/admin/theses/edit/${id}` },
          { key: "duplicate", label: t("duplicate"), icon: Copy, run: () => actions.onDuplicate(id) },
          { key: "copy", label: t("copyLink"), icon: Link2, run: copyLink },
          // Only a published file can be read there. Not a link: the menu's
          // links are fetched ahead of a click, and this one counts a download.
          live && Boolean(thesis.fileUrl) && {
            key: "download",
            label: t("downloadPdf"),
            icon: Download,
            run: () => window.location.assign(`/api/theses/${id}/file?download=1`),
          },
        ],
        // Checked and published are separate: a thesis can be either without the other.
        [
          verified
            ? { key: "verify", label: t("unverifyMetadata"), icon: ShieldOff, run: () => actions.onUnverify(id) }
            : { key: "verify", label: t("verifyMetadata"), icon: ShieldCheck, run: () => actions.onVerify(id) },
          !verified &&
            thesis.status !== "pending_review" && {
              key: "review",
              label: t("submitForReview"),
              icon: ClipboardCheck,
              run: () => actions.onSubmitForReview(id),
            },
        ],
        [
          live
            ? { key: "publish", label: t("unpublish"), icon: XCircle, run: () => actions.onUnpublish(id) }
            : { key: "publish", label: t("publish"), icon: CheckCircle2, run: () => actions.onPublish(id) },
          thesis.status === "archived"
            ? { key: "archive", label: t("restore"), icon: ArchiveRestore, run: () => actions.onUnarchive(id) }
            : { key: "archive", label: t("archive"), icon: Archive, run: () => actions.onArchive(id) },
        ],
        [{ key: "delete", label: t("delete"), icon: Trash2, danger: true, run: () => actions.onDeleteRequest(id, thesis.title) }],
      ]}
    />
  );
}
