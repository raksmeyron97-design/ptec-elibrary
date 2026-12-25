"use client";

import Link from "next/link";
import { useCallback, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { useToast } from "@/components/admin/kit";
import { uploadToZima } from "@/app/actions/upload";
import { createPost, updatePost, checkSlugAvailableAction } from "@/app/(admin)/admin/(protected)/posts/actions";
import MarkdownEditor from "@/components/admin/posts/MarkdownEditor";
import PostPublishPanel, { type PostNeed } from "@/components/admin/posts/PostPublishPanel";
import PostEventDetails, { type EventDraft } from "@/components/admin/posts/PostEventDetails";
import PostCoverUploader, { type CoverItem } from "@/components/admin/posts/PostCoverUploader";
import SeoSettings, { Counter } from "@/components/admin/posts/SeoSettings";
import PostFormStickyActions from "@/components/admin/posts/PostFormStickyActions";
import PostPreviewModal from "@/components/admin/posts/PostPreviewModal";
import { usePostAutosave } from "@/components/admin/posts/usePostAutosave";
import { day, dayTime, fromTimeInput, toTimeInput } from "@/components/admin/content/dates";
import { Field, FormShell, SlugField, focusFirstInvalidAfterPaint } from "@/components/admin/kit/form";
import { SITE_URL } from "@/lib/seo/site";
import { slugify } from "@/lib/admin/posts-shared";
import { makeUid, postFolder } from "@/lib/book-utils";
import { validatePost, type PostValidationErrors } from "@/lib/admin/post-validation";
import type { PostCategory, PostStatus, PostVisibility } from "@/lib/admin/posts-shared";
import { capSlug } from "@/lib/slug";

// A slug derived from the title is capped to its first words (SEO Phase 2.8,
// D8). SlugField derives only while the record has no slug of its own, so an
// existing record's slug — and one typed by hand — is never touched.
const derivedSlug = (value: string) => capSlug(slugify(value));

type Phase = "idle" | "uploading" | "saving";

export type PostInitial = {
  id: string;
  title: string;
  slug: string;
  category: string;
  excerpt: string | null;
  content: string;
  coverUrls: string[];
  coverMeta: Record<string, { alt?: string; isHero?: boolean }>;
  tags: string[];
  status: PostStatus;
  scheduledAt: string | null;
  visibility: PostVisibility;
  seoTitle: string | null;
  seoDescription: string | null;
  ogImage: string | null;
  featured: boolean;
  eventStartAt: string | null;
  eventEndAt: string | null;
  eventLocation: string | null;
  eventFormat: string | null;
  eventRegistrationUrl: string | null;
  eventRegistrationDeadline: string | null;
  eventStatusOverride: string | null;
  createdAt: string | null;
};

export default function PostForm({
  initial,
  authorName,
}: {
  initial?: PostInitial;
  authorName: string;
}) {
  const router = useRouter();
  const toast = useToast();
  const t = useTranslations("adminPostForm");
  const tSlug = useTranslations("adminPostForm.slug");
  const isEdit = !!initial;
  const locale = useLocale();

  const [phase, setPhase] = useState<Phase>("idle");
  const [uploadProgress, setUploadProgress] = useState("");
  const [error, setError] = useState<string | null>(null);
  const [editorTab, setEditorTab] = useState<"write" | "preview">("write");
  const [previewOpen, setPreviewOpen] = useState(false);

  const [title, setTitle] = useState(initial?.title ?? "");
  const [slug, setSlug] = useState(initial?.slug ?? "");
  const [excerpt, setExcerpt] = useState(initial?.excerpt ?? "");
  const [content, setContent] = useState(initial?.content ?? "");
  const [tags, setTags] = useState<string[]>(initial?.tags ?? []);
  const [category, setCategory] = useState<PostCategory>((initial?.category as PostCategory) ?? "Research");
  const [status, setStatus] = useState<PostStatus>(initial?.status ?? "draft");
  const [scheduledAt, setScheduledAt] = useState(toTimeInput(initial?.scheduledAt ?? null));
  const [visibility, setVisibility] = useState<PostVisibility>(initial?.visibility ?? "public");
  const [seoTitle, setSeoTitle] = useState(initial?.seoTitle ?? "");
  const [seoDescription, setSeoDescription] = useState(initial?.seoDescription ?? "");
  const [ogImage, setOgImage] = useState(initial?.ogImage ?? "");
  const [fieldErrors, setFieldErrors] = useState<PostValidationErrors>({});
  const [restoreVersion, setRestoreVersion] = useState(0);

  // Featured flag + event fields (the latter only apply when category "Event").
  const [featured, setFeatured] = useState(initial?.featured ?? false);
  const [event, setEvent] = useState<EventDraft>({
    startAt: toTimeInput(initial?.eventStartAt ?? null),
    endAt: toTimeInput(initial?.eventEndAt ?? null),
    location: initial?.eventLocation ?? "",
    format: initial?.eventFormat ?? "",
    registrationUrl: initial?.eventRegistrationUrl ?? "",
    registrationDeadline: toTimeInput(initial?.eventRegistrationDeadline ?? null),
    statusOverride: initial?.eventStatusOverride ?? "",
  });
  const patchEvent = useCallback((next: Partial<EventDraft>) => setEvent((e) => ({ ...e, ...next })), []);

  const [coverItems, setCoverItems] = useState<CoverItem[]>(() =>
    (initial?.coverUrls ?? []).map((url, idx) => ({
      kind: "existing",
      url,
      markedForRemoval: false,
      alt: initial?.coverMeta?.[url]?.alt ?? "",
      isHero: initial?.coverMeta?.[url]?.isHero ?? idx === 0,
    })),
  );
  const [coverError, setCoverError] = useState<string | null>(null);

  const busy = phase !== "idle";
  const wasPublished = initial?.status === "published";

  const heroUrl = useMemo(() => {
    const hero = coverItems.find((it) => it.isHero && !(it.kind === "existing" && it.markedForRemoval));
    if (!hero) return null;
    return hero.kind === "existing" ? hero.url : hero.objectUrl;
  }, [coverItems]);

  const uploadedImages = useMemo(
    () =>
      coverItems
        .filter((it): it is Extract<CoverItem, { kind: "existing" }> => it.kind === "existing" && !it.markedForRemoval)
        .map((it) => ({ url: it.url, alt: it.alt })),
    [coverItems],
  );

  const autosave = usePostAutosave(initial?.id, {
    title, slug, excerpt, content, category, tags, status, scheduledAt, visibility,
    seoTitle, seoDescription, ogImage, featured, event,
    coverUrls: uploadedImages.map((i) => i.url),
  });

  function restoreDraft() {
    if (!autosave.found) return;
    const p = autosave.found.payload;
    if (typeof p.title === "string") setTitle(p.title);
    if (typeof p.slug === "string") setSlug(p.slug);
    if (typeof p.excerpt === "string") setExcerpt(p.excerpt);
    if (typeof p.content === "string") setContent(p.content);
    if (typeof p.category === "string") setCategory(p.category as PostCategory);
    if (Array.isArray(p.tags)) setTags(p.tags as string[]);
    if (typeof p.status === "string") setStatus(p.status as PostStatus);
    if (typeof p.scheduledAt === "string") setScheduledAt(p.scheduledAt);
    if (typeof p.visibility === "string") setVisibility(p.visibility as PostVisibility);
    if (typeof p.seoTitle === "string") setSeoTitle(p.seoTitle);
    if (typeof p.seoDescription === "string") setSeoDescription(p.seoDescription);
    if (typeof p.ogImage === "string") setOgImage(p.ogImage);
    if (typeof p.featured === "boolean") setFeatured(p.featured);
    if (p.event && typeof p.event === "object") setEvent((prev) => ({ ...prev, ...(p.event as Partial<EventDraft>) }));
    setRestoreVersion((v) => v + 1);
    autosave.forget();
  }

  function discardDraft() {
    autosave.discard();
    autosave.forget();
  }

  function goTo(key: PostNeed["key"]) {
    if (key === "content") setEditorTab("write");
    const el = document.querySelector<HTMLElement>(`[data-need="${key}"]`);
    el?.scrollIntoView({ block: "center" });
    // The text box is back in the page only after the tab has changed.
    window.setTimeout(() => {
      (el?.matches("input, textarea") ? el : el?.querySelector<HTMLElement>("textarea, input"))?.focus({ preventScroll: true });
    }, 0);
  }

  async function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    setError(null);
    setFieldErrors({});

    const submitter = (e.nativeEvent as SubmitEvent).submitter as HTMLButtonElement | null;
    const intent = submitter?.value === "draft" ? "draft" : "submit";
    const effectiveStatus: PostStatus = intent === "draft" ? "draft" : status;

    const finalSlug = slugify(slug || title);
    const isEventCategory = category === "Event";
    const eventStartIso = isEventCategory && event.startAt ? fromTimeInput(event.startAt) : null;
    const eventEndIso = isEventCategory && event.endAt ? fromTimeInput(event.endAt) : null;
    const eventDeadlineIso =
      isEventCategory && event.registrationDeadline ? fromTimeInput(event.registrationDeadline) : null;

    const errors = validatePost({
      title,
      slug: finalSlug,
      category,
      content,
      excerpt,
      tags,
      status: effectiveStatus,
      scheduledAt: effectiveStatus === "scheduled" ? fromTimeInput(scheduledAt) : null,
      event: isEventCategory
        ? {
            startAt: eventStartIso,
            endAt: eventEndIso,
            registrationUrl: event.registrationUrl,
            registrationDeadline: eventDeadlineIso,
          }
        : undefined,
    });
    setFieldErrors(errors);
    if (Object.keys(errors).length > 0) {
      setError(t("fixFirst"));
      if (errors.content) setEditorTab("write");
      focusFirstInvalidAfterPaint(() => document.querySelector<HTMLElement>(".af-shell"));
      return;
    }

    try {
      const newItems = coverItems.filter((it): it is Extract<CoverItem, { kind: "new" }> => it.kind === "new");

      const uploadedUrls: string[] = [];
      if (newItems.length > 0) {
        setPhase("uploading");
        // postFolder() is the one builder for storage segments: ASCII only
        // (Khmer in the x-folder header is percent-encoded and then refused)
        // and clamped under Zima's 80-character-per-segment cap.
        const folder = postFolder(title, makeUid());
        for (let i = 0; i < newItems.length; i++) {
          setUploadProgress(t("uploadingImage", { current: i + 1, total: newItems.length }));
          const { file } = newItems[i];
          const ext = file.name.split(".").pop()?.toLowerCase() || "jpg";
          const imageFile = new File([file], `image-${String(i + 1).padStart(2, "0")}.${ext}`, { type: file.type });
          const fd = new FormData();
          fd.append("file", imageFile);
          const res = await uploadToZima(fd, folder);
          if ("error" in res) throw new Error(t("imageUploadFailed", { error: res.error }));
          uploadedUrls.push(res.publicUrl);
        }
      }

      let newIdx = 0;
      const finalUrls: string[] = [];
      const coverMeta: Record<string, { alt?: string; isHero?: boolean }> = {};
      for (const item of coverItems) {
        if (item.kind === "existing") {
          if (item.markedForRemoval) continue;
          finalUrls.push(item.url);
          coverMeta[item.url] = { alt: item.alt, isHero: item.isHero };
        } else {
          const uploadedUrl = uploadedUrls[newIdx];
          newIdx++;
          if (uploadedUrl === undefined) continue;
          finalUrls.push(uploadedUrl);
          coverMeta[uploadedUrl] = { alt: item.alt, isHero: item.isHero };
        }
      }

      setPhase("saving");
      setUploadProgress(t("savingPost"));

      const payload = new FormData();
      payload.set("title", title.trim());
      payload.set("slug", finalSlug);
      payload.set("category", category);
      payload.set("excerpt", excerpt);
      payload.set("content", content);
      payload.set("coverUrls", JSON.stringify(finalUrls));
      payload.set("coverMeta", JSON.stringify(coverMeta));
      payload.set("tags", JSON.stringify(tags));
      payload.set("status", effectiveStatus);
      payload.set("scheduledAt", (effectiveStatus === "scheduled" && fromTimeInput(scheduledAt)) || "");
      payload.set("visibility", visibility);
      payload.set("featured", featured ? "true" : "false");
      // Event fields — the server persists these only when category is "Event".
      payload.set("eventStartAt", eventStartIso ?? "");
      payload.set("eventEndAt", eventEndIso ?? "");
      payload.set("eventLocation", isEventCategory ? event.location.trim() : "");
      payload.set("eventFormat", isEventCategory ? event.format : "");
      payload.set("eventRegistrationUrl", isEventCategory ? event.registrationUrl.trim() : "");
      payload.set("eventRegistrationDeadline", eventDeadlineIso ?? "");
      payload.set("eventStatusOverride", isEventCategory ? event.statusOverride : "");
      payload.set("seoTitle", seoTitle.trim());
      payload.set("seoDescription", seoDescription.trim());
      payload.set("ogImage", ogImage.trim());

      // Best-effort cleanup — fire and forget. If the save below throws a
      // real validation error the draft is already gone, but nothing in the
      // UI is lost (the user just retries the same in-memory form).
      autosave.discard();

      if (isEdit && initial) {
        const res = await updatePost(initial.id, payload);
        if (res && !res.success) throw new Error(res.error);
        setPhase("idle");
        setUploadProgress("");
        autosave.markSaved();
        toast.success(t("saveSuccess"));
        router.refresh();
      } else {
        const res = await createPost(payload);
        if (res && !res.success) throw new Error(res.error);
        toast.success(t("saveSuccess"));
        if (res?.id) router.push(`/admin/posts/edit/${res.id}`);
        else router.push("/admin/posts");
      }
    } catch (err) {
      setPhase("idle");
      setUploadProgress("");
      setError(err instanceof Error ? err.message : t("saveFailed"));
    }
  }

  const dateLabel =
    status === "scheduled" && scheduledAt
      ? t("scheduledFor", { date: dayTime(fromTimeInput(scheduledAt), locale) })
      : initial?.createdAt ? day(initial.createdAt, locale) : t("justNow");
  const stateLine = initial
    ? initial.status === "scheduled" && initial.scheduledAt
      ? t("scheduledFor", { date: dayTime(initial.scheduledAt, locale) })
      : t(`state.${initial.status}`, { date: day(initial.createdAt, locale) })
    : undefined;
  const errorOf = (key: keyof PostValidationErrors) => (fieldErrors[key] ? t(`errors.${key}`) : undefined);

  const needs: PostNeed[] = [
    { key: "title", done: Boolean(title.trim()) },
    { key: "content", done: Boolean(content.trim()) },
    { key: "photo", done: heroUrl !== null },
    { key: "excerpt", done: Boolean(excerpt.trim()) },
    { key: "tags", done: tags.length > 0 },
  ];

  return (
    <>
      <FormShell
        backHref="/admin/posts"
        backLabel={t("backToPosts")}
        title={isEdit ? t("editTitle") : t("newTitle")}
        twoTone
        description={stateLine}
        headerActions={
          wasPublished && (
            <Link href={`/posts/${initial?.slug}`} target="_blank" className="ct-band-link">
              <ExternalLink aria-hidden="true" />
              {t("viewOnSite")}
            </Link>
          )
        }
        onSubmit={handleSubmit}
        context={
          <PostPublishPanel
            status={status}
            onStatusChange={setStatus}
            scheduledAt={scheduledAt}
            onScheduledAtChange={setScheduledAt}
            scheduledAtError={errorOf("scheduledAt")}
            visibility={visibility}
            onVisibilityChange={setVisibility}
            category={category}
            onCategoryChange={setCategory}
            tags={tags}
            tagsKey={restoreVersion}
            tagsError={errorOf("tags")}
            onTagsChange={setTags}
            featured={featured}
            onFeaturedChange={setFeatured}
            needs={needs}
            onNeed={goTo}
            disabled={busy}
          />
        }
        actions={
          <PostFormStickyActions
            isEdit={isEdit}
            status={status}
            scheduledAtSet={!!scheduledAt}
            wasPublished={wasPublished}
            submitting={busy}
            progress={uploadProgress}
            onPreview={() => setPreviewOpen(true)}
            autosaveStatus={autosave.status}
            idleText={stateLine ?? t("keptAsYouWrite")}
          />
        }
      >
        {autosave.found && (
          <div className="af-note af-note--wait mb-6">
            <p>{t("unsavedFrom", { date: dayTime(autosave.found.updatedAt, locale) })}</p>
            <p className="flex flex-wrap gap-x-6">
              <button type="button" onClick={restoreDraft} className="adm-link font-bold">{t("restore")}</button>
              <button type="button" onClick={discardDraft} className="adm-link">{t("discard")}</button>
            </p>
          </div>
        )}
        {error && <div role="alert" className="af-note af-note--bad mb-6">{error}</div>}

        <div className="af-fields ct-form-fields">
          <PostCoverUploader items={coverItems} onItemsChange={setCoverItems} disabled={busy} error={coverError} onError={setCoverError} />

          <div>
            <textarea
              data-need="title"
              rows={1}
              value={title}
              // A title is one line of text; it only wraps on the screen.
              onChange={(e) => setTitle(e.target.value.replace(/\n/g, " "))}
              onKeyDown={(e) => { if (e.key === "Enter") e.preventDefault(); }}
              required
              disabled={busy}
              placeholder={t("titlePlaceholder")}
              aria-label={t("title")}
              aria-invalid={!!fieldErrors.title || undefined}
              aria-describedby={fieldErrors.title ? "title-error" : undefined}
              className="ct-headline"
            />
            {fieldErrors.title && <p id="title-error" className="af-error">{errorOf("title")}</p>}
          </div>

          <SlugField
            value={slug}
            onChange={setSlug}
            source={title}
            routePrefix="/posts"
            siteUrl={SITE_URL}
            slugify={derivedSlug}
            // Closed over the post's own id so editing a post never reports its
            // own slug as taken.
            checkAvailability={(candidate) => checkSlugAvailableAction(candidate, initial?.id)}
            disabled={busy}
            error={errorOf("slug")}
            labels={{
              label: tSlug("label"),
              autoHint: tSlug("auto"),
              reset: tSlug("reset"),
              checking: tSlug("checking"),
              available: tSlug("available"),
              taken: tSlug("taken"),
            }}
          />

          <Field
            label={t("excerpt")}
            hint={t("excerptAutoHint")}
            error={errorOf("excerpt")}
            labelSuffix={<Counter length={excerpt.length} max={160} />}
          >
            {(p) => (
              <textarea {...p} data-need="excerpt" rows={2} value={excerpt} onChange={(e) => setExcerpt(e.target.value)} disabled={busy} placeholder={t("excerptPlaceholder")} />
            )}
          </Field>

          <div data-need="content">
            <MarkdownEditor
              name="content"
              value={content}
              onChange={setContent}
              disabled={busy}
              required
              invalid={!!fieldErrors.content}
              tab={editorTab}
              onTabChange={setEditorTab}
              images={uploadedImages}
            />
            {fieldErrors.content && <p className="af-error">{errorOf("content")}</p>}
          </div>
        </div>

        {category === "Event" && (
          <PostEventDetails
            value={event}
            onChange={patchEvent}
            disabled={busy}
            errors={{
              startAt: errorOf("eventStartAt"),
              endAt: errorOf("eventEndAt"),
              registrationUrl: errorOf("eventRegistrationUrl"),
            }}
          />
        )}

        <SeoSettings
          seoTitle={seoTitle}
          seoDescription={seoDescription}
          ogImage={ogImage}
          onSeoTitleChange={setSeoTitle}
          onSeoDescriptionChange={setSeoDescription}
          onOgImageChange={setOgImage}
          fallbackTitle={title}
          fallbackDescription={excerpt}
          fallbackImage={heroUrl}
          siteUrl={SITE_URL}
          slug={slug}
          disabled={busy}
        />
      </FormShell>

      <PostPreviewModal
        open={previewOpen}
        onClose={() => setPreviewOpen(false)}
        post={{ title, category, tags, excerpt, content, coverUrl: heroUrl, authorName, dateLabel }}
      />
    </>
  );
}
