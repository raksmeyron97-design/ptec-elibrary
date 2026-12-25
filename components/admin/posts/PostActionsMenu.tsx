"use client";

import { Archive, CheckCircle2, Copy, Eye, ExternalLink, Link2, Pencil, Trash2, XCircle } from "lucide-react";
import { useTranslations } from "next-intl";
import ActionMenu from "@/components/admin/content/ActionMenu";
import { useToast } from "@/components/admin/kit";
import type { PostListRow } from "@/lib/admin/posts-shared";

export type PostRowActions = {
  onPreview: (post: PostListRow) => void;
  onPublish: (id: string) => void;
  onUnpublish: (id: string) => void;
  onArchive: (id: string) => void;
  onDuplicate: (id: string) => void;
  onDeleteRequest: (id: string, title: string) => void;
};

/** What can be done with one post, the edit and delete buttons included: a phone shows only this. */
export default function PostActionsMenu({ post, busy, actions }: { post: PostListRow; busy: boolean; actions: PostRowActions }) {
  const t = useTranslations("adminPosts.actions");
  const toast = useToast();
  const live = post.status === "published";

  async function copyLink() {
    try {
      await navigator.clipboard.writeText(`${window.location.origin}/posts/${post.slug}`);
      toast.success(t("linkCopied"));
    } catch {
      toast.error(t("linkCopyFailed"));
    }
  }

  return (
    <ActionMenu
      label={t("menuFor", { title: post.title })}
      busy={busy}
      groups={[
        [
          { key: "edit", label: t("edit"), icon: Pencil, href: `/admin/posts/edit/${post.id}` },
          { key: "preview", label: t("preview"), icon: Eye, run: () => actions.onPreview(post) },
          live && { key: "view", label: t("viewPublic"), icon: ExternalLink, href: `/posts/${post.slug}`, newTab: true },
          { key: "copy", label: t("copyLink"), icon: Link2, run: copyLink },
          { key: "duplicate", label: t("duplicate"), icon: Copy, run: () => actions.onDuplicate(post.id) },
        ],
        [
          live
            ? { key: "publish", label: t("unpublish"), icon: XCircle, run: () => actions.onUnpublish(post.id) }
            : { key: "publish", label: t("publish"), icon: CheckCircle2, run: () => actions.onPublish(post.id) },
          post.status !== "archived" && { key: "archive", label: t("archive"), icon: Archive, run: () => actions.onArchive(post.id) },
        ],
        [{ key: "delete", label: t("delete"), icon: Trash2, danger: true, run: () => actions.onDeleteRequest(post.id, post.title) }],
      ]}
    />
  );
}
