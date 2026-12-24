"use client";

import { useEffect, useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { useRouter } from "next/navigation";
import { Bookmark, Check, Ellipsis, Heart, Share } from "lucide-react";
import { createClient } from "@/lib/supabase/client";
import { togglePostLike, togglePostSave } from "@/app/actions/post-engagement";
import { play } from "@/lib/motion/play";

interface PostActionsProps {
  postId: string;
  postTitle: string;
  initialLikeCount: number;
  initialSaveCount: number;
  initialLiked: boolean;
  initialSaved: boolean;
}

const SWELL: Keyframe[] = [
  { transform: "scale(.7)" },
  { transform: "scale(1.18)", offset: 0.6 },
  { transform: "none" },
];

const HALF =
  "focus-field focus-inset inline-flex min-h-11 flex-1 cursor-pointer items-center justify-center gap-2 whitespace-nowrap px-4 text-[14.5px] font-semibold transition-colors duration-150 disabled:opacity-60 md:min-w-[104px] md:flex-none";

const SHARE_ROW =
  "focus-field focus-inset flex min-h-[50px] w-full cursor-pointer items-center gap-3 rounded-lg px-2 text-left text-[15px] font-medium text-text-heading no-underline transition-colors duration-150 hover:bg-paper";

const DISC = "flex size-[34px] flex-none items-center justify-center rounded-full text-white";

/** Save and Like as one control, and Share beside them. */
export default function PostActions({
  postId,
  postTitle,
  initialLikeCount,
  initialSaveCount,
  initialLiked,
  initialSaved,
}: PostActionsProps) {
  const t = useTranslations("posts");
  const router = useRouter();
  const [isPending, startTransition] = useTransition();

  const [liked, setLiked] = useState(initialLiked);
  const [saved, setSaved] = useState(initialSaved);
  const [likeCount, setLikeCount] = useState(initialLikeCount);
  const [saveCount, setSaveCount] = useState(initialSaveCount);
  const likeIcon = useRef<HTMLSpanElement>(null);
  const saveIcon = useRef<HTMLSpanElement>(null);

  async function requireAuth(): Promise<boolean> {
    const { data: { user } } = await createClient().auth.getUser();
    if (!user) {
      router.push("/auth/login");
      return false;
    }
    return true;
  }

  const onLike = () =>
    startTransition(async () => {
      if (!(await requireAuth())) return;
      const { liked: now, error } = await togglePostLike(postId);
      if (error || now === undefined) return;
      setLiked(now);
      setLikeCount((c) => (now ? c + 1 : Math.max(0, c - 1)));
      if (now) play(likeIcon.current, SWELL, 240);
    });

  const onSave = () =>
    startTransition(async () => {
      if (!(await requireAuth())) return;
      const { saved: now, error } = await togglePostSave(postId);
      if (error || now === undefined) return;
      setSaved(now);
      setSaveCount((c) => (now ? c + 1 : Math.max(0, c - 1)));
      if (now) play(saveIcon.current, SWELL, 240);
    });

  return (
    <div className="flex w-full gap-2.5 md:w-auto">
      <div className="flex flex-1 overflow-hidden rounded-[10px] border border-border-strong bg-bg-surface md:flex-none">
        <button
          type="button"
          onClick={onSave}
          disabled={isPending}
          aria-pressed={saved}
          className={`${HALF} ${saved ? "bg-info-soft text-brand" : "text-text-heading hover:bg-info-soft"}`}
        >
          <span ref={saveIcon} className="flex">
            <Bookmark aria-hidden="true" className="size-[18px]" fill={saved ? "currentColor" : "none"} />
          </span>
          {saved ? t("saved") : t("save")}
          {saveCount > 0 && <span className="font-normal tabular-nums">{saveCount}</span>}
        </button>
        <button
          type="button"
          onClick={onLike}
          disabled={isPending}
          aria-pressed={liked}
          className={`${HALF} border-l border-border-strong ${liked ? "bg-danger-soft text-danger" : "text-text-heading hover:bg-info-soft"}`}
        >
          <span ref={likeIcon} className="flex">
            <Heart aria-hidden="true" className="size-[18px]" fill={liked ? "currentColor" : "none"} />
          </span>
          {liked ? t("liked") : t("like")}
          {likeCount > 0 && <span className="font-normal tabular-nums">{likeCount}</span>}
        </button>
      </div>
      <SharePanel postTitle={postTitle} />
    </div>
  );
}

function SharePanel({ postTitle }: { postTitle: string }) {
  const t = useTranslations("posts");
  const root = useRef<HTMLDivElement>(null);
  const button = useRef<HTMLButtonElement>(null);
  const tick = useRef<SVGSVGElement>(null);
  const timer = useRef<ReturnType<typeof setTimeout> | null>(null);
  const [open, setOpen] = useState(false);
  const [copied, setCopied] = useState(false);
  // Read when the panel opens: the address bar is the only source that stays
  // right across locale prefixes, and it does not exist on the server.
  const [url, setUrl] = useState("");
  // `navigator.share` is on phones and some desktops.
  const [canShareNatively, setCanShareNatively] = useState(false);

  function toggle() {
    setUrl(`${window.location.origin}${window.location.pathname}`);
    setCanShareNatively("share" in navigator);
    setCopied(false);
    setOpen((v) => !v);
  }

  useEffect(() => {
    if (!open) return;
    const onPointer = (e: PointerEvent) => {
      if (!root.current?.contains(e.target as Node)) setOpen(false);
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key !== "Escape") return;
      setOpen(false);
      button.current?.focus();
    };
    document.addEventListener("pointerdown", onPointer);
    document.addEventListener("keydown", onKey);
    return () => {
      document.removeEventListener("pointerdown", onPointer);
      document.removeEventListener("keydown", onKey);
    };
  }, [open]);

  useEffect(() => {
    if (copied) play(tick.current, [{ transform: "scale(.4)", opacity: 0 }, { transform: "none", opacity: 1 }], 200);
  }, [copied]);
  useEffect(() => () => { if (timer.current) clearTimeout(timer.current); }, []);

  async function copy() {
    try {
      await navigator.clipboard.writeText(url);
    } catch {
      // Not allowed here (insecure page, or a permission policy). The link is
      // in the field beside the button, ready to select, so do not claim it
      // was copied.
      return;
    }
    setCopied(true);
    if (timer.current) clearTimeout(timer.current);
    timer.current = setTimeout(() => setCopied(false), 1800);
  }

  async function shareNatively() {
    try {
      await navigator.share({ title: postTitle, url });
    } catch {
      // AbortError when the reader dismisses the sheet — not a failure.
    }
  }

  return (
    <div ref={root} className="md:relative">
      <button
        ref={button}
        type="button"
        onClick={toggle}
        aria-expanded={open}
        className="focus-field inline-flex min-h-[46px] cursor-pointer items-center gap-2 rounded-[10px] bg-brand px-4 text-[14.5px] font-semibold text-brand-contrast transition-colors duration-150 hover:bg-brand-hover md:px-5"
      >
        <Share aria-hidden="true" className="size-[18px]" />
        {t("shareNative")}
      </button>

      {open && (
        <section
          aria-label={t("shareTitle")}
          className="post-pop absolute z-30 mt-2.5 rounded-xl border border-divider bg-bg-surface px-2 py-4 shadow-[0_16px_40px_rgba(11,21,48,.16)] max-md:inset-x-0 md:right-0 md:w-[344px]"
        >
          <p className="mx-2 mb-1.5 text-[15px] font-semibold text-text-heading">{t("shareTitle")}</p>
          <ul className="list-none">
            <li>
              <a
                href={`https://www.facebook.com/sharer/sharer.php?u=${encodeURIComponent(url)}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("shareFacebook")}
                className={SHARE_ROW}
              >
                <span aria-hidden="true" className={`${DISC} bg-[#0866FF]`}>
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M13.5 21v-7.5h2.7l.4-3.1h-3.1V8.5c0-.9.3-1.5 1.5-1.5h1.7V4.2c-.3 0-1.3-.1-2.4-.1-2.4 0-4 1.5-4 4.1v2.2H7.6v3.1h2.7V21z" />
                  </svg>
                </span>
                Facebook
              </a>
            </li>
            <li>
              <a
                href={`https://t.me/share/url?url=${encodeURIComponent(url)}&text=${encodeURIComponent(postTitle)}`}
                target="_blank"
                rel="noopener noreferrer"
                aria-label={t("shareTelegram")}
                className={SHARE_ROW}
              >
                <span aria-hidden="true" className={`${DISC} bg-[#1C8ADB]`}>
                  <svg width="19" height="19" viewBox="0 0 24 24" fill="currentColor">
                    <path d="M20.6 4.3 3.5 10.9c-.9.4-.9 1 .1 1.3l4.2 1.3 9.3-5.9-7.3 7.1-.3 4c.4 0 .6-.2.9-.5l2.1-2 4.3 3.2c.8.4 1.4.2 1.6-.8l2.9-13.4c.2-1-.3-1.4-.7-.9z" />
                  </svg>
                </span>
                Telegram
              </a>
            </li>
            {canShareNatively && (
              <li>
                <button type="button" onClick={shareNatively} className={SHARE_ROW}>
                  <span aria-hidden="true" className={`${DISC} bg-[#59677E]`}>
                    <Ellipsis className="size-[19px]" />
                  </span>
                  {t("shareMoreApps")}
                </button>
              </li>
            )}
          </ul>
          <div className="mx-2 mt-2.5 flex items-center gap-2 border-t border-divider pt-3.5">
            <input
              readOnly
              value={url}
              aria-label={t("shareLinkLabel")}
              onFocus={(e) => e.currentTarget.select()}
              className="focus-field h-11 min-w-0 flex-1 text-ellipsis rounded-lg border border-reader-control-border bg-paper px-3 text-[16px] text-text-body md:text-[14px]"
            />
            <button
              type="button"
              onClick={copy}
              className="focus-field inline-flex min-h-11 min-w-[92px] flex-none cursor-pointer items-center justify-center gap-1.5 rounded-lg border border-brand px-3.5 text-[14.5px] font-semibold text-brand transition-colors duration-150 hover:bg-info-soft"
            >
              {copied && <Check ref={tick} aria-hidden="true" className="size-4" strokeWidth={2.4} />}
              <span role="status">{copied ? t("shareCopiedShort") : t("shareCopy")}</span>
            </button>
          </div>
        </section>
      )}
    </div>
  );
}
