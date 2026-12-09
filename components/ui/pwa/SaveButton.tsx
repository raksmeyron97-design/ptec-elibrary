"use client";

// components/ui/SaveButton.tsx
import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { toggleSaveBook } from "@/app/actions/saved-books";
import Icon from "@/components/ui/core/Icon";

type SaveButtonProps = {
  bookId: string;
  bookSlug: string;
  initialSaved: boolean;
  isLoggedIn: boolean;
  /** The button's box — the book page sizes it per breakpoint. */
  className?: string;
  /** e.g. "lg:sr-only" to keep the label for screen readers only. */
  labelClassName?: string;
};

export default function SaveButton({
  bookId,
  bookSlug,
  initialSaved,
  isLoggedIn,
  className = "focus-field inline-flex min-h-11 items-center justify-center gap-2 rounded-lg border border-border-strong bg-bg-surface px-5 text-[15px] font-medium text-text-heading transition-colors hover:border-brand hover:text-brand disabled:opacity-60",
  labelClassName = "",
}: SaveButtonProps) {
  const t = useTranslations("resourceActions");
  const [saved, setSaved]       = useState(initialSaved);
  const [isPending, startTransition] = useTransition();

  function handleClick() {
    if (!isLoggedIn) {
      window.location.href = `/auth/login?callbackUrl=/books/${bookSlug}`;
      return;
    }
    // Optimistic update
    setSaved((v) => !v);
    startTransition(async () => {
      try {
        const result = await toggleSaveBook(bookId, bookSlug);
        setSaved(result.saved);
      } catch {
        // Revert on error
        setSaved((v) => !v);
      }
    });
  }

  return (
    <button
      type="button"
      onClick={handleClick}
      disabled={isPending}
      className={className}
    >
      <Icon
        name={saved ? "bookmark" : "bookmark-plus"}
        className={`text-[18px] ${saved ? "text-brand" : ""}`}
      />
      <span className={labelClassName}>{saved ? t("saved") : t("saveBook")}</span>
    </button>
  );
}
