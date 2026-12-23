"use client";

import { useState, useCallback, useTransition, useRef, useEffect, useMemo } from "react";
import { useLocale, useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import Link from "next/link";
import { ChevronDown, Heart } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { play } from "@/lib/motion/play";
import { langFor } from "@/lib/i18n/script";
import { BUTTON_PRIMARY, SECTION_HEADING_LATIN_FIRST, TEXT_TAB, TEXT_TAB_OFF, TEXT_TAB_ON } from "@/components/ui/record/styles";
import { createComment, deleteComment, updateComment, toggleCommentLike, getCommentLikes } from "@/app/actions/post-comments";

/* ─── Types ─── */
interface CommentAuthor {
  full_name: string | null;
  email: string | null;
}
interface Comment {
  id: string;
  body: string;
  created_at: string;
  user_id: string;
  parent_id: string | null;
  is_edited?: boolean;
  author: CommentAuthor | null;
}
interface Props {
  postId: string;
  postSlug: string;
  initialComments: Comment[];
  currentUserId: string | null;
  /** May this viewer soft-delete somebody ELSE's comment? Narrower than
   *  "works in the admin panel" on purpose: the delete runs under RLS, where only
   *  `public.is_admin()` (admin / super_admin) may touch another user's row.
   *  Offering the control to staff and librarians made it look as though the
   *  comment had been removed when the write had matched nothing. */
  canModerate: boolean;
}

/* ─── Helpers ─── */
function getInitial(name: string): string {
  return name.trim().charAt(0).toUpperCase();
}
// Every string below comes from the `posts` namespace — the comment thread
// printed English ("Reply", "5m ago", "Login to comment") on /km/posts/*.
type PostsT = ReturnType<typeof useTranslations<"posts">>;

function getAuthorName(author: CommentAuthor | null, t: PostsT): string {
  return author?.full_name ?? author?.email ?? t("commentAnonymous");
}
function timeAgo(iso: string, t: PostsT, locale: string): string {
  const diff = Date.now() - new Date(iso).getTime();
  const m = Math.floor(diff / 60000);
  if (m < 1)  return t("commentJustNow");
  if (m < 60) return t("commentMinutesAgo", { n: m });
  const h = Math.floor(m / 60);
  if (h < 24) return t("commentHoursAgo", { n: h });
  const d = Math.floor(h / 24);
  if (d < 30) return t("commentDaysAgo", { n: d });
  return new Date(iso).toLocaleDateString(locale === "km" ? "km-KH" : "en-US", { month: "short", day: "numeric", year: "numeric" });
}

/** A quiet text control under a comment. */
const ACTION =
  "focus-field inline-flex min-h-11 cursor-pointer items-center gap-1.5 rounded-sm text-[14px] font-medium text-text-muted transition-colors duration-150 hover:text-brand disabled:cursor-not-allowed disabled:opacity-60";

const DELETE = ACTION.replace("hover:text-brand", "hover:text-danger");

/* ─── Avatar: the first letter of a name ─── */
function Avatar({ name, size = "md" }: { name: string; size?: "sm" | "md" }) {
  return (
    <span
      aria-hidden="true"
      className={`flex flex-none items-center justify-center rounded-full bg-brand/10 font-semibold text-brand ${
        size === "sm" ? "size-8 text-[13px]" : "size-10 text-[15px]"
      }`}
    >
      {getInitial(name)}
    </span>
  );
}

/* ─── Like button ─── */
function HeartButton({ count, liked, onToggle }: { count: number; liked: boolean; onToggle: () => void }) {
  const t = useTranslations("posts");
  const icon = useRef<HTMLSpanElement>(null);
  return (
    <button
      type="button"
      // Fires when signed out too: that is what leads to the login page.
      onClick={() => {
        if (!liked) play(icon.current, [{ transform: "scale(.7)" }, { transform: "scale(1.18)", offset: 0.6 }, { transform: "none" }], 240);
        onToggle();
      }}
      aria-pressed={liked}
      className={`${ACTION} ${liked ? "!text-danger" : ""}`}
    >
      <span ref={icon} className="flex">
        <Heart aria-hidden="true" className="size-4" fill={liked ? "currentColor" : "none"} />
      </span>
      {liked ? t("liked") : t("like")}
      {count > 0 && <span className="tabular-nums">{count}</span>}
    </button>
  );
}

/* ─── Comment likes — via Server Actions ─── */
function useCommentLikes(commentId: string, currentUserId: string | null) {
  const router = useRouter();
  const [likes, setLikes] = useState(0);
  const [liked, setLiked] = useState(false);

  useEffect(() => {
    let cancelled = false;
    getCommentLikes(commentId).then(({ likeCount, likedByMe, error }) => {
      if (cancelled || error) return;
      setLikes(likeCount);
      setLiked(likedByMe);
    });
    return () => { cancelled = true; };
  }, [commentId]);

  const toggle = useCallback(async () => {
    if (!currentUserId) {
      router.push("/auth/login");
      return;
    }
    const wasLiked = liked;
    const wasCount = likes;
    // optimistic
    setLiked(!wasLiked);
    setLikes(wasLiked ? wasCount - 1 : wasCount + 1);
    const { liked: serverLiked, error } = await toggleCommentLike(commentId);
    if (error || serverLiked === undefined) {
      setLiked(wasLiked);
      setLikes(wasCount);
    } else {
      // reconcile with server truth
      setLiked(serverLiked);
      setLikes(serverLiked ? wasCount + 1 : wasCount - 1);
    }
  }, [commentId, currentUserId, liked, likes, router]);

  return { likes, liked, toggle };
}

/* ─── Typing indicator dots ─── */
function TypingDots() {
  return (
    <span className="inline-flex items-center gap-0.5 px-1">
      {[0,1,2].map(i => (
        <span key={i} className="w-1.5 h-1.5 rounded-full bg-brand/50 cmnt-typing-dot"
          style={{ animationDelay: `${i * 0.18}s` }} />
      ))}
    </span>
  );
}

/* ─── Realtime typing presence hook ─── */
function useTypingPresence(postId: string, currentUserId: string | null) {
  const supabase = useMemo(() => createClient(), []);
  const [typingUsers, setTypingUsers] = useState<string[]>([]);
  const channelRef = useRef<ReturnType<typeof supabase.channel> | null>(null);

  useEffect(() => {
    if (!currentUserId) return;
    const channel = supabase.channel(`comments:${postId}`, {
      config: { presence: { key: currentUserId } },
    });

    channel
      .on("presence", { event: "sync" }, () => {
        const state = channel.presenceState();
        const typing: string[] = [];
        for (const [uid, entries] of Object.entries(state)) {
          if (uid !== currentUserId && Array.isArray(entries)) {
            const isTyping = entries.some(
              (e: Record<string, unknown>) => e.typing === true
            );
            if (isTyping) typing.push(uid);
          }
        }
        setTypingUsers(typing);
      })
      .subscribe();

    channelRef.current = channel;
    return () => { supabase.removeChannel(channel); };
  }, [postId, currentUserId, supabase]);

  const startTyping = useCallback(() => {
    channelRef.current?.track({ typing: true });
  }, []);

  const stopTyping = useCallback(() => {
    channelRef.current?.track({ typing: false });
  }, []);

  return { typingUsers, startTyping, stopTyping };
}

/* ─── Auto-grow textarea ─── */
function AutoTextarea({ value, onChange, onFocus, onBlur, label, placeholder, disabled, maxLength, className }: {
  value: string; onChange: (v: string) => void; onFocus?: () => void; onBlur?: () => void;
  label: string; placeholder?: string; disabled?: boolean; maxLength?: number; className?: string;
}) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useEffect(() => {
    const el = ref.current;
    if (!el) return;
    el.style.height = "auto";
    el.style.height = `${el.scrollHeight}px`;
  }, [value]);
  return (
    <textarea
      ref={ref}
      value={value}
      onChange={e => onChange(e.target.value)}
      onFocus={onFocus}
      onBlur={onBlur}
      aria-label={label}
      placeholder={placeholder}
      disabled={disabled}
      maxLength={maxLength}
      rows={2}
      className={`w-full resize-none overflow-hidden leading-relaxed ${className}`}
    />
  );
}

/* ─── Comment Form ─── */
function CommentForm({
  postId, postSlug, parentId, initialBody, onSuccess, onCancel, placeholder, isEdit,
  onTypingStart, onTypingStop,
}: {
  postId: string; postSlug: string; parentId?: string | null;
  initialBody?: string; onSuccess: (body?: string) => void;
  onCancel?: () => void; placeholder?: string; isEdit?: boolean;
  onTypingStart?: () => void; onTypingStop?: () => void;
}) {
  const t = useTranslations("posts");
  const [body, setBody] = useState(initialBody ?? "");
  const [error, setError] = useState<string | null>(null);
  const [isPending, startTransition] = useTransition();
  const charLeft = 2000 - body.length;

  function handleSubmit(e: React.FormEvent) {
    e.preventDefault();
    if (!body.trim()) return;
    setError(null);
    startTransition(async () => {
      onTypingStop?.();
      if (isEdit) {
        // edit mode — just call onSuccess with new body, parent handles update
        onSuccess(body.trim());
        return;
      }
      const result = await createComment(postId, postSlug, body, parentId);
      if (result.error) { setError(result.error); }
      else { setBody(""); onSuccess(); }
    });
  }

  return (
    <form onSubmit={handleSubmit} className="flex flex-col gap-3">
      {/* The box is the field boundary; `focus-shell` (app/globals.css) gives it
          the shared focus state and keeps the textarea from drawing a second one. */}
      <div className="focus-shell rounded-lg border border-reader-control-border bg-bg-surface">
        <AutoTextarea
          value={body}
          onChange={setBody}
          onFocus={onTypingStart}
          onBlur={onTypingStop}
          label={placeholder ?? t("writeComment")}
          placeholder={placeholder ?? t("commentPlaceholder")}
          disabled={isPending}
          maxLength={2000}
          className="block min-h-[88px] bg-transparent px-4 py-3 text-[16px] text-text-heading outline-none placeholder:text-text-muted disabled:opacity-60"
        />
      </div>
      <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
        <button type="submit" disabled={isPending || !body.trim()} aria-busy={isPending} className={BUTTON_PRIMARY}>
          {isEdit ? t("commentSave") : parentId ? t("commentReply") : t("commentPost")}
        </button>
        {onCancel && (
          <button type="button" onClick={onCancel} disabled={isPending} className={ACTION}>
            {t("commentCancel")}
          </button>
        )}
        {charLeft < 200 && (
          <span className={`text-[14px] tabular-nums ${charLeft < 50 ? "text-danger" : "text-text-muted"}`}>
            {t("commentCharsLeft", { n: charLeft })}
          </span>
        )}
      </div>

      {error && <p role="alert" className="text-[14px] text-danger">{error}</p>}
    </form>
  );
}

const BODY = "mt-1 whitespace-pre-wrap text-[16px] leading-[1.7] text-text-body [overflow-wrap:anywhere] [&:lang(km)]:leading-[1.9]";

/* ─── Who wrote it, and when ─── */
function CommentHead({ name, date, note }: { name: string; date: string; note?: string }) {
  return (
    <p className="text-[14px] text-text-muted">
      <strong className="text-[15px] font-semibold text-text-heading">{name}</strong>
      {" · "}
      {date}
      {note && ` ${note}`}
    </p>
  );
}

/* ─── Single reply row ─── */
function ReplyItem({ reply, currentUserId, canModerate, postSlug, onDelete }: {
  reply: Comment; currentUserId: string | null; canModerate: boolean;
  postSlug: string; onDelete: () => void;
}) {
  const t = useTranslations("posts");
  const locale = useLocale();
  const { likes, liked, toggle } = useCommentLikes(reply.id, currentUserId);
  const [isDeleting, startDeleting] = useTransition();
  const [deleted, setDeleted] = useState(false);
  const authorName = getAuthorName(reply.author, t);
  const canDelete = canModerate || reply.user_id === currentUserId;

  if (deleted) return null;

  return (
    <div className="cmnt-fade-in flex gap-3">
      <Avatar name={authorName} size="sm" />
      <div className="min-w-0 flex-1">
        <CommentHead name={authorName} date={timeAgo(reply.created_at, t, locale)} />
        <p lang={langFor(reply.body, locale) ?? undefined} className={BODY}>{reply.body}</p>
        <div className="flex flex-wrap items-center gap-x-5">
          <HeartButton count={likes} liked={liked} onToggle={toggle} />
          {canDelete && (
            <button type="button" onClick={() => {
              if (!confirm(t("commentDeleteReplyConfirm"))) return;
              startDeleting(async () => {
                const res = await deleteComment(reply.id, postSlug);
                if (!res.error) { setDeleted(true); onDelete(); }
              });
            }} disabled={isDeleting} className={DELETE}>
              {isDeleting ? "…" : t("commentDelete")}
            </button>
          )}
        </div>
      </div>
    </div>
  );
}

/* ─── Comment item ─── */
function CommentItem({
  comment, replies, currentUserId, canModerate, postId, postSlug, onReplySuccess,
}: {
  comment: Comment; replies: Comment[]; currentUserId: string | null;
  canModerate: boolean; postId: string; postSlug: string;
  onReplySuccess: () => void;
}) {
  const t = useTranslations("posts");
  const locale = useLocale();
  const [showReply, setShowReply] = useState(false);
  const [showReplies, setShowReplies] = useState(true);
  const [deleted, setDeleted] = useState(false);
  const [isDeleting, startDeleting] = useTransition();
  const [isEditing, setIsEditing] = useState(false);
  const [editedBody, setEditedBody] = useState(comment.body);
  const [editError, setEditError] = useState<string | null>(null);
  const { likes, liked, toggle: toggleLike } = useCommentLikes(comment.id, currentUserId);
  const router = useRouter();
  const supabase = createClient();

  const authorName = getAuthorName(comment.author, t);
  const canDelete = canModerate || comment.user_id === currentUserId;
  const canEdit   = comment.user_id === currentUserId;
  const isOwner   = comment.user_id === currentUserId;

  function handleDelete() {
    if (!confirm(t("commentDeleteConfirm"))) return;
    startDeleting(async () => {
      const res = await deleteComment(comment.id, postSlug);
      if (!res.error) { setDeleted(true); onReplySuccess(); }
    });
  }

  async function handleReplyClick() {
    if (!currentUserId) {
      const { data: { user } } = await supabase.auth.getUser();
      if (!user) { router.push("/auth/login"); return; }
    }
    setShowReply(v => !v);
  }

  if (deleted) return null;

  return (
    <div className="cmnt-fade-in flex gap-3.5">
      <Avatar name={authorName} />

      <div className="min-w-0 flex-1">
        {isEditing ? (
          <div className="mb-2">
            <CommentForm
              postId={postId} postSlug={postSlug}
              initialBody={editedBody} isEdit
              onSuccess={async (newBody) => {
                if (!newBody) { setIsEditing(false); return; }
                setEditError(null);
                const res = await updateComment(comment.id, newBody, postSlug);
                if (res.error) {
                  setEditError(res.error);
                } else {
                  setEditedBody(newBody);
                  setIsEditing(false);
                }
              }}
              onCancel={() => { setIsEditing(false); setEditError(null); }}
            />
            {editError && <p role="alert" className="mt-1 text-[14px] text-danger">{editError}</p>}
          </div>
        ) : (
          <>
            <CommentHead
              name={isOwner ? `${authorName} (${t("commentBadgeYou")})` : authorName}
              date={timeAgo(comment.created_at, t, locale)}
              // From the DB flag, or an edit made just now.
              note={comment.is_edited || editedBody !== comment.body ? t("commentEdited") : undefined}
            />
            <p lang={langFor(editedBody, locale) ?? undefined} className={BODY}>{editedBody}</p>

            <div className="flex flex-wrap items-center gap-x-5">
              <HeartButton count={likes} liked={liked} onToggle={toggleLike} />
              <button type="button" onClick={handleReplyClick} aria-expanded={showReply} className={ACTION}>
                {t("commentReply")}
              </button>
              {canEdit && (
                <button type="button" onClick={() => setIsEditing(true)} className={ACTION}>
                  {t("commentEdit")}
                </button>
              )}
              {canDelete && (
                <button type="button" onClick={handleDelete} disabled={isDeleting} className={DELETE}>
                  {isDeleting ? "…" : t("commentDelete")}
                </button>
              )}
              {replies.length > 0 && (
                <button type="button" onClick={() => setShowReplies(v => !v)} aria-expanded={showReplies} className={ACTION}>
                  {showReplies ? t("commentHideReplies") : t("commentReplyCount", { count: replies.length })}
                  <ChevronDown aria-hidden="true" className={`size-4 transition-transform duration-200 motion-reduce:transition-none ${showReplies ? "rotate-180" : ""}`} />
                </button>
              )}
            </div>
          </>
        )}

        {/* Reply form */}
        {showReply && !isEditing && (
          <div className="cmnt-fade-in mb-2 mt-2">
            <CommentForm
              postId={postId} postSlug={postSlug} parentId={comment.id}
              placeholder={t("commentReplyTo", { name: authorName })}
              onSuccess={() => { setShowReply(false); onReplySuccess(); }}
              onCancel={() => setShowReply(false)}
            />
          </div>
        )}

        {/* Replies */}
        {replies.length > 0 && showReplies && (
          <div className="mt-3 flex flex-col gap-4 border-l border-divider pl-4">
            {replies.map(reply => (
              <ReplyItem key={reply.id} reply={reply}
                currentUserId={currentUserId} canModerate={canModerate}
                postSlug={postSlug} onDelete={onReplySuccess} />
            ))}
          </div>
        )}
      </div>
    </div>
  );
}

/* ─── Main export ─── */
export default function CommentsSection({
  postId, postSlug, initialComments, currentUserId, canModerate,
}: Props) {
  const t = useTranslations("posts");
  const locale = useLocale();
  const supabase = useMemo(() => createClient(), []);
  const [comments, setComments] = useState<Comment[]>(initialComments);
  const [refreshKey, setRefreshKey] = useState(0);
  const [sort, setSort] = useState<"oldest" | "newest">("oldest");
  const { typingUsers, startTyping, stopTyping } = useTypingPresence(postId, currentUserId);

  const topLevel = comments
    .filter(c => !c.parent_id)
    .sort((a, b) => {
      const d = new Date(a.created_at).getTime() - new Date(b.created_at).getTime();
      return sort === "newest" ? -d : d;
    });
  const repliesFor = (parentId: string) =>
    comments.filter(c => c.parent_id === parentId)
      .sort((a, b) => new Date(a.created_at).getTime() - new Date(b.created_at).getTime());

  const refresh = useCallback(async () => {
    const { data } = await supabase
      .from("post_comments")
      .select("id, body, created_at, user_id, parent_id, is_edited, author:profiles!user_id(full_name, email)")
      .eq("post_id", postId)
      .eq("is_deleted", false)
      .order("created_at", { ascending: true });
    if (data) setComments(data as unknown as Comment[]);
    setRefreshKey(k => k + 1);
  }, [supabase, postId]);

  // ── Realtime: auto-insert new comments from other users ──
  useEffect(() => {
    const channel = supabase
      .channel(`post_comments:${postId}`)
      .on(
        "postgres_changes",
        { event: "INSERT", schema: "public", table: "post_comments", filter: `post_id=eq.${postId}` },
        () => { refresh(); }
      )
      .subscribe();
    return () => { supabase.removeChannel(channel); };
  }, [supabase, postId, refresh]);

  const totalCount = topLevel.length;

  return (
    <section aria-labelledby="post-comments" data-rise className="mt-11 border-t border-divider pt-8">
      <div className="flex flex-wrap items-baseline justify-between gap-x-6">
        <h2 id="post-comments" className={`${SECTION_HEADING_LATIN_FIRST} scroll-mt-24`}>
          {t("commentsHeading")}
          {totalCount > 0 && (
            <span className="ml-2.5 font-sans text-[15px] font-normal tabular-nums text-text-muted">{totalCount}</span>
          )}
        </h2>

        {totalCount > 1 && (
          <div role="group" aria-label={t("sortLabel")} className="flex gap-5">
            {(["oldest", "newest"] as const).map(s => (
              <button key={s} type="button" onClick={() => setSort(s)} aria-pressed={sort === s}
                className={`${TEXT_TAB} min-h-11 ${sort === s ? TEXT_TAB_ON : TEXT_TAB_OFF}`}>
                {s === "oldest" ? t("sortOldest") : t("sortNewest")}
              </button>
            ))}
          </div>
        )}
      </div>

      {currentUserId ? (
        <div className="mt-4">
          <CommentForm
            postId={postId} postSlug={postSlug} onSuccess={() => { stopTyping(); refresh(); }}
            onTypingStart={startTyping}
            onTypingStop={stopTyping}
          />
        </div>
      ) : (
        <p className="mt-2.5 text-text-body">
          {totalCount === 0 && `${t("commentsEmptyTitle")}${locale === "km" ? "។" : "."} `}
          <Link href="/auth/login" className="focus-field rounded-sm font-semibold text-brand hover:underline">
            {t("commentLoginTitle")}
          </Link>
        </p>
      )}

      {totalCount > 0 && (
        <div key={refreshKey} className="mt-7 flex flex-col gap-6">
          {topLevel.map(comment => (
            <CommentItem
              key={comment.id}
              comment={comment}
              replies={repliesFor(comment.id)}
              currentUserId={currentUserId}
              canModerate={canModerate}
              postId={postId}
              postSlug={postSlug}
              onReplySuccess={refresh}
            />
          ))}
        </div>
      )}

      {/* Someone else is writing. */}
      {typingUsers.length > 0 && (
        <p className="cmnt-fade-in mt-4 flex items-center gap-2 text-[14px] text-text-muted">
          <TypingDots />
          {t("commentTyping")}
        </p>
      )}

      <style>{`
        @media (prefers-reduced-motion: no-preference) {
          .cmnt-fade-in { animation: cmntFadeIn 0.25s ease; }
          .cmnt-typing-dot { animation: cmntTypingBounce 1.2s ease-in-out infinite; }
        }
        @keyframes cmntFadeIn {
          from { opacity: 0; transform: translateY(6px); }
        }
        @keyframes cmntTypingBounce {
          0%, 80%, 100% { transform: translateY(0); opacity: 0.4; }
          40%            { transform: translateY(-4px); opacity: 1; }
        }
      `}</style>
    </section>
  );
}
