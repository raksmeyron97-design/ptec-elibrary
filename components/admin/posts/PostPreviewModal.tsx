"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import Markdown from "@/app/[locale]/(public)/posts/[slug]/Markdown";
import Popup from "@/components/admin/content/Popup";
import Segments from "@/components/admin/content/Segments";
import type { PostCategory } from "@/lib/admin/posts-shared";

export type PostPreviewData = {
  title: string;
  category: PostCategory;
  tags: string[];
  excerpt: string;
  /** null while the text is on its way. */
  content: string | null;
  coverUrl: string | null;
  authorName: string;
  dateLabel: string;
};

/** The post as readers will see it, at the width of a computer or a phone. */
export default function PostPreviewModal({
  open,
  post,
  foot,
  onClose,
}: {
  open: boolean;
  post: PostPreviewData | null;
  foot?: React.ReactNode;
  onClose: () => void;
}) {
  const t = useTranslations("adminPostForm.preview");
  const tCategory = useTranslations("adminPosts.categories");
  const [viewport, setViewport] = useState<"desktop" | "mobile">("desktop");

  return (
    <Popup
      open={open}
      onClose={onClose}
      title={t("heading")}
      size="l"
      foot={foot}
      tools={
        <div className="hidden w-56 md:block">
          <Segments
            label={t("width")}
            value={viewport}
            onChange={setViewport}
            options={[
              { value: "desktop", label: t("desktop") },
              { value: "mobile", label: t("mobile") },
            ]}
          />
        </div>
      }
    >
      {post && (
        <article className="ct-preview" data-width={viewport}>
          {post.coverUrl && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={post.coverUrl} alt="" />
          )}
          <p className="adm-meta">
            {tCategory(post.category)} · {post.dateLabel}
          </p>
          <h3 dir="auto">{post.title || t("untitled")}</h3>
          <p className="adm-meta">{post.authorName}</p>
          {post.excerpt && <p className="ct-preview-lead" dir="auto">{post.excerpt}</p>}
          {post.content === null ? (
            <div className="skeleton h-40 rounded" aria-hidden="true" />
          ) : post.content.trim() ? (
            <div className="prose-content">
              <Markdown content={post.content} />
            </div>
          ) : (
            <p className="adm-meta">{t("nothingYet")}</p>
          )}
          {post.tags.length > 0 && <p className="ct-rule ct-soft">{post.tags.map((tag) => `#${tag}`).join("  ")}</p>}
        </article>
      )}
    </Popup>
  );
}
