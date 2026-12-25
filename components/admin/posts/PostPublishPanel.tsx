"use client";

import { Check, Plus } from "lucide-react";
import { useTranslations } from "next-intl";
import Segments from "@/components/admin/content/Segments";
import { ContextPanel, Field, FormSelect } from "@/components/admin/kit/form";
import TagInput from "@/components/ui/core/TagInput";
import { CATEGORIES, VISIBILITY_OPTIONS, type PostCategory, type PostStatus, type PostVisibility } from "@/lib/admin/posts-shared";

const STATUS_VALUES: PostStatus[] = ["draft", "published", "scheduled"];

export type PostNeed = { key: "title" | "content" | "excerpt" | "photo" | "tags"; done: boolean };

/** Beside the text: when the post goes out, who reads it and where it belongs. */
export default function PostPublishPanel({
  status,
  onStatusChange,
  scheduledAt,
  onScheduledAtChange,
  scheduledAtError,
  visibility,
  onVisibilityChange,
  category,
  onCategoryChange,
  tags,
  tagsKey,
  tagsError,
  onTagsChange,
  featured,
  onFeaturedChange,
  needs,
  onNeed,
  disabled,
}: {
  status: PostStatus;
  onStatusChange: (status: PostStatus) => void;
  scheduledAt: string;
  onScheduledAtChange: (value: string) => void;
  scheduledAtError?: string;
  visibility: PostVisibility;
  onVisibilityChange: (visibility: PostVisibility) => void;
  category: PostCategory;
  onCategoryChange: (category: PostCategory) => void;
  tags: string[];
  /** Changes when the tags are replaced from outside: the tag box owns its list. */
  tagsKey: number;
  tagsError?: string;
  onTagsChange: (tags: string[]) => void;
  featured: boolean;
  onFeaturedChange: (featured: boolean) => void;
  needs: PostNeed[];
  /** Goes to the field that is still empty. */
  onNeed: (key: PostNeed["key"]) => void;
  disabled?: boolean;
}) {
  const t = useTranslations("adminPostForm");
  const tCategory = useTranslations("adminPosts.categories");
  const done = needs.filter((need) => need.done).length;

  return (
    <>
      <ContextPanel title={t("publish.settings")}>
        <div className="af-fields">
          <div>
            <Segments
              label={t("publish.statusAria")}
              value={status}
              onChange={onStatusChange}
              disabled={disabled}
              options={STATUS_VALUES.map((value) => ({ value, label: t(`publish.status.${value}.label`) }))}
            />
            <p className="af-hint">{t(`publish.status.${status}.help`)}</p>
          </div>
          {status === "scheduled" && (
            <Field label={t("publish.publishDate")} required error={scheduledAtError}>
              {(p) => (
                <input
                  {...p}
                  type="datetime-local"
                  value={scheduledAt}
                  onChange={(e) => onScheduledAtChange(e.target.value)}
                  onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
                  disabled={disabled}
                />
              )}
            </Field>
          )}
          <FormSelect
            name=""
            label={t("publish.category")}
            required
            value={category}
            onChange={(v) => onCategoryChange(v as PostCategory)}
            disabled={disabled}
            options={CATEGORIES.map((c) => ({ value: c, label: tCategory(c) }))}
          />
          <FormSelect
            name=""
            label={t("publish.visibility")}
            value={visibility}
            onChange={(v) => onVisibilityChange(v as PostVisibility)}
            disabled={disabled}
            options={VISIBILITY_OPTIONS.map((v) => ({ value: v, label: t(`publish.visibilityLabels.${v}`) }))}
          />
          <div data-need="tags">
            <Field label={t("tags")} htmlFor="post-tags" error={tagsError}>
            <TagInput
              id="post-tags"
              key={tagsKey}
              name=""
              defaultTags={tags}
              onChange={onTagsChange}
              disabled={disabled}
              max={10}
              placeholder={t("tagsPlaceholder")}
            />
            </Field>
          </div>
          <label className="af-choice">
            <input type="checkbox" checked={featured} onChange={(e) => onFeaturedChange(e.target.checked)} disabled={disabled} />
            <span>
              <b>{t("featured.label")}</b>
              <small>{t("featured.help")}</small>
            </span>
          </label>
        </div>
      </ContextPanel>

      <section className="af-side">
        <div className="ct-head-row">
          <h2 className="adm-title">{t("needs.heading")}</h2>
          <span className="ct-counter">{t("needs.count", { done, total: needs.length })}</span>
        </div>
        <div className="ct-meter" aria-hidden="true">
          <span style={{ transform: `scaleX(${done / needs.length})` }} />
        </div>
        <ul className="ct-needs">
          {needs.map((need) => (
            <li key={need.key} data-done={need.done || undefined}>
              {need.done ? <Check aria-hidden="true" /> : <Plus aria-hidden="true" />}
              {need.done ? (
                <span>
                  {t(`needs.${need.key}`)} <span className="sr-only">{t("needs.done")}</span>
                </span>
              ) : (
                <button type="button" onClick={() => onNeed(need.key)}>
                  {t(`needs.${need.key}`)}
                </button>
              )}
            </li>
          ))}
        </ul>
      </section>
    </>
  );
}
