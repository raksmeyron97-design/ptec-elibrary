"use client";

import Link from "next/link";
import { Pencil, Trash2 } from "lucide-react";
import { useLocale, useTranslations } from "next-intl";
import PostActionsMenu, { type PostRowActions } from "@/components/admin/posts/PostActionsMenu";
import { LongTitle } from "@/components/admin/kit";
import Thumb from "@/components/admin/content/Thumb";
import { day, dayTime } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import type { PostListRow, PostStatus } from "@/lib/admin/posts-shared";

export const POST_STATUS_WORD: Record<PostStatus, string> = {
  published: "adm-word adm-word--ok",
  scheduled: "adm-word adm-word--go",
  draft: "adm-word",
  archived: "adm-word adm-word--plain",
};

/** The posts, each with its photo. On a narrow screen the row folds into a block. */
export default function PostsTable({
  rows,
  selectedIds,
  busyId,
  canEdit,
  onToggleSelect,
  onToggleSelectAll,
  actions,
}: {
  rows: PostListRow[];
  selectedIds: Set<string>;
  busyId: string | null;
  canEdit: boolean;
  onToggleSelect: (id: string) => void;
  onToggleSelectAll: () => void;
  actions: PostRowActions;
}) {
  const t = useTranslations("adminPosts.table");
  const tStatus = useTranslations("adminPosts.status");
  const tCategory = useTranslations("adminPosts.categories");
  const tAct = useTranslations("adminPosts.actions");
  const locale = useLocale();
  const nf = numberFormat(locale);

  return (
    <div className="ct-list">
      <table className="adm-table ct-table">
        <caption className="sr-only">{t("caption")}</caption>
        <thead>
          <tr>
            {canEdit && (
              <th scope="col" className="ct-col-check">
                <label className="ct-check">
                  <input type="checkbox" checked={selectedIds.size === rows.length} onChange={onToggleSelectAll} />
                  <span className="sr-only">{t("selectAll")}</span>
                </label>
              </th>
            )}
            <th scope="col">{t("titleCol")}</th>
            <th scope="col" style={{ width: 136 }}>{t("category")}</th>
            <th scope="col" style={{ width: 178 }}>{t("statusCol")}</th>
            <th scope="col" style={{ width: 84 }}>{t("views")}</th>
            <th scope="col" style={{ width: 118 }}>{t("updated")}</th>
            {canEdit && (
              <th scope="col" style={{ width: 116 }}>
                <span className="sr-only">{t("actionsCol")}</span>
              </th>
            )}
          </tr>
        </thead>
        <tbody>
          {rows.map((post) => {
            const busy = busyId === post.id;
            const when =
              post.status === "scheduled" ? dayTime(post.scheduledAt, locale) : post.status === "published" ? day(post.createdAt, locale) : null;
            return (
              <tr key={post.id} data-selected={selectedIds.has(post.id) || undefined} aria-busy={busy || undefined}>
                {canEdit && (
                  <td className="ct-c-check">
                    <label className="ct-check">
                      <input type="checkbox" checked={selectedIds.has(post.id)} onChange={() => onToggleSelect(post.id)} />
                      <span className="sr-only">{t("selectOne", { title: post.title })}</span>
                    </label>
                  </td>
                )}
                <td className="ct-c-main">
                  <div className="ct-item">
                    <Thumb url={post.coverUrl} />
                    <div>
                      <LongTitle title={post.title}>
                        <button type="button" className="adm-title" dir="auto" onClick={() => actions.onPreview(post)}>
                          <span className="adm-clamp">{post.title}</span>
                        </button>
                      </LongTitle>
                      <div className="adm-meta">{t("by", { name: post.author })}</div>
                    </div>
                  </div>
                </td>
                <td className="ct-c-line ct-soft">{tCategory(post.category)}</td>
                <td className="ct-c-line">
                  <span className={`ct-stack ${POST_STATUS_WORD[post.status]}`}>{tStatus(post.status)}</span>
                  {when && <span className="ct-stack adm-meta">{when}</span>}
                </td>
                <td className="ct-c-line ct-soft ct-num">
                  {nf.format(post.views)} <span className="ct-label">{t("viewsWord")}</span>
                </td>
                <td className="ct-c-line ct-soft">
                  <span className="ct-label">{t("updated")} </span>
                  {day(post.updatedAt, locale)}
                </td>
                {canEdit && (
                  <td className="ct-c-acts">
                    <div className="ct-acts">
                      <Link href={`/admin/posts/edit/${post.id}`} className="adm-act ct-wide" aria-label={tAct("editFor", { title: post.title })} title={tAct("edit")}>
                        <Pencil aria-hidden="true" />
                      </Link>
                      <button
                        type="button"
                        className="adm-act adm-act--danger ct-wide"
                        disabled={busy}
                        aria-label={tAct("deleteFor", { title: post.title })}
                        title={tAct("delete")}
                        onClick={() => actions.onDeleteRequest(post.id, post.title)}
                      >
                        <Trash2 aria-hidden="true" />
                      </button>
                      <PostActionsMenu post={post} busy={busy} actions={actions} />
                    </div>
                  </td>
                )}
              </tr>
            );
          })}
        </tbody>
      </table>
    </div>
  );
}
