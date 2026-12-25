"use client";

import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import BulkActionBar from "@/components/admin/posts/BulkActionBar";
import PostsTable from "@/components/admin/posts/PostsTable";
import PostPreviewModal, { type PostPreviewData } from "@/components/admin/posts/PostPreviewModal";
import type { PostRowActions } from "@/components/admin/posts/PostActionsMenu";
import { day, dayTime } from "@/components/admin/content/dates";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import DeletePostDialog, { type DeleteTarget } from "@/components/admin/posts/DeletePostDialog";
import { PostEmptyState, PostNoResultsState } from "@/components/admin/posts/PostEmptyState";
import type { PostListRow } from "@/lib/admin/posts-shared";
import {
  publishPost,
  unpublishPost,
  archivePost,
  duplicatePost,
  deletePost,
  bulkUpdatePosts,
  getPostPreview,
  type BulkPostAction,
} from "@/app/(admin)/admin/(protected)/posts/actions";
import { useCan } from "@/components/admin/access/AdminCapabilities";

export default function PostsListClient({
  rows,
  hasAnyPostsAtAll,
  showing,
}: {
  rows: PostListRow[];
  /** The line with the number of posts; the bulk bar takes its place. */
  showing: React.ReactNode;
  /** Distinguishes "zero posts ever created" from "zero posts match the current filters". */
  hasAnyPostsAtAll: boolean;
}) {
  const router = useRouter();
  const t = useTranslations("adminPosts.toasts");
  const toast = useToast();
  const [, startTransition] = useTransition();
  const locale = useLocale();
  const tAct = useTranslations("adminPosts.actions");
  const canEdit = useCan("posts.edit");
  const [ticked, setSelectedIds] = useState<Set<string>>(new Set());
  // Only what is on this page: nothing may happen to a post nobody can see.
  const selectedIds = new Set(rows.filter((row) => ticked.has(row.id)).map((row) => row.id));
  const [previewed, setPreviewed] = useState<PostListRow | null>(null);
  const [previewOpen, setPreviewOpen] = useState(false);
  const [body, setBody] = useState<{ id: string; content: string; tags: string[] } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);
  const [deleteTarget, setDeleteTarget] = useState<DeleteTarget | null>(null);

  function toggleSelect(id: string) {
    const next = new Set(selectedIds);
    if (!next.delete(id)) next.add(id);
    setSelectedIds(next);
  }

  function toggleSelectAll() {
    setSelectedIds(selectedIds.size === rows.length ? new Set() : new Set(rows.map((r) => r.id)));
  }

  function openPreview(post: PostListRow) {
    setPreviewed(post);
    setPreviewOpen(true);
    if (body?.id === post.id) return;
    getPostPreview(post.id)
      .then((data) => setBody({ id: post.id, content: data?.content ?? "", tags: data?.tags ?? [] }))
      .catch(() => setBody({ id: post.id, content: "", tags: [] }));
  }

  async function runRowAction(id: string, fn: () => Promise<unknown>) {
    setBusyId(id);
    try {
      await fn();
      toast.success(t("updated"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("failed"));
    } finally {
      setBusyId(null);
    }
  }

  async function runBulkAction(action: BulkPostAction, payload?: { category?: string }) {
    setBulkBusy(true);
    try {
      await bulkUpdatePosts(Array.from(selectedIds), action, payload);
      setSelectedIds(new Set());
      toast.success(t("updated"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("bulkFailed"));
    } finally {
      setBulkBusy(false);
    }
  }

  async function confirmDelete() {
    if (!deleteTarget) return;
    setBulkBusy(true);
    try {
      if (deleteTarget.kind === "single") {
        await deletePost(deleteTarget.id);
      } else {
        await bulkUpdatePosts(deleteTarget.ids, "delete");
        setSelectedIds(new Set());
      }
      setDeleteTarget(null);
      toast.success(t("deleted"));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("deleteFailed"));
    } finally {
      setBulkBusy(false);
    }
  }

  if (rows.length === 0) {
    return hasAnyPostsAtAll ? (
      <>
        {showing}
        <PostNoResultsState />
      </>
    ) : (
      <PostEmptyState />
    );
  }

  const actions: PostRowActions = {
    onPreview: openPreview,
    onPublish: (id) => runRowAction(id, () => publishPost(id)),
    onUnpublish: (id) => runRowAction(id, () => unpublishPost(id)),
    onArchive: (id) => runRowAction(id, () => archivePost(id)),
    onDuplicate: (id) => runRowAction(id, () => duplicatePost(id)),
    onDeleteRequest: (id, title) => setDeleteTarget({ kind: "single", id, title }),
  };

  const preview: PostPreviewData | null = previewed && {
    title: previewed.title,
    category: previewed.category,
    excerpt: previewed.excerpt ?? "",
    coverUrl: previewed.coverUrl,
    authorName: previewed.author,
    dateLabel: previewed.status === "scheduled" ? dayTime(previewed.scheduledAt, locale) : day(previewed.createdAt, locale),
    content: body?.id === previewed.id ? body.content : null,
    tags: body?.id === previewed.id ? body.tags : [],
  };

  return (
    <>
      {canEdit && selectedIds.size > 0 ? (
        <BulkActionBar
          count={selectedIds.size}
          busy={bulkBusy}
          onPublish={() => runBulkAction("publish")}
          onUnpublish={() => runBulkAction("unpublish")}
          onChangeCategory={(category) => runBulkAction("category", { category })}
          onArchive={() => runBulkAction("archive")}
          onDelete={() => setDeleteTarget({ kind: "bulk", ids: Array.from(selectedIds) })}
          onClear={() => setSelectedIds(new Set())}
        />
      ) : (
        showing
      )}

      <PostsTable
        rows={rows}
        selectedIds={selectedIds}
        busyId={busyId}
        canEdit={canEdit}
        onToggleSelect={toggleSelect}
        onToggleSelectAll={toggleSelectAll}
        actions={actions}
      />

      <PostPreviewModal
        open={previewOpen}
        post={preview}
        onClose={() => setPreviewOpen(false)}
        foot={
          previewed && (canEdit || previewed.status === "published") ? (
            <>
              {previewed.status === "published" && (
                <Link href={`/posts/${previewed.slug}`} target="_blank" className={BTN_SECONDARY}>
                  {tAct("viewPublic")}
                </Link>
              )}
              {canEdit && (
                <Link href={`/admin/posts/edit/${previewed.id}`} className={BTN_PRIMARY}>
                  {tAct("edit")}
                </Link>
              )}
            </>
          ) : undefined
        }
      />

      <DeletePostDialog target={deleteTarget} busy={bulkBusy} onCancel={() => setDeleteTarget(null)} onConfirm={confirmDelete} />
    </>
  );
}
