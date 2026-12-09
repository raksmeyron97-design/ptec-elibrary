"use client";

import { useState, useCallback, useRef } from "react";
import { Check } from "lucide-react";
import { saveBookNote } from "@/app/actions/book-notes";
import Link from "next/link";
import { useLocale, useTranslations } from "next-intl";

type SaveStatus = "idle" | "saving" | "saved" | "error";

export default function BookNotes({
  bookId,
  initialContent,
  isLoggedIn,
  bookSlug,
}: {
  bookId: string;
  initialContent: string;
  isLoggedIn: boolean;
  bookSlug: string;
}) {
  const locale = useLocale();
  const t = useTranslations("resourceActions");
  const [content, setContent] = useState(initialContent);
  const [status, setStatus] = useState<SaveStatus>("idle");
  const debounceRef = useRef<ReturnType<typeof setTimeout> | null>(null);

  const scheduleAutoSave = useCallback(
    (text: string) => {
      if (debounceRef.current) clearTimeout(debounceRef.current);
      debounceRef.current = setTimeout(async () => {
        setStatus("saving");
        const result = await saveBookNote(bookId, text);
        setStatus(result.success ? "saved" : "error");
        setTimeout(() => setStatus("idle"), 2500);
      }, 1000);
    },
    [bookId]
  );

  const handleChange = (e: React.ChangeEvent<HTMLTextAreaElement>) => {
    setContent(e.target.value);
    scheduleAutoSave(e.target.value);
  };

  if (!isLoggedIn) {
    return (
      <div>
        <h3 className="text-[15px] font-semibold text-text-heading">{t("notesTitle")}</h3>
        <Link
          href={`/auth/login?callbackUrl=${locale === "km" ? "/km" : ""}/books/${bookSlug}`}
          className="focus-field mt-1 inline-flex min-h-11 items-center text-[14px] font-semibold text-brand hover:underline lg:min-h-9"
        >
          {t("notesSignIn")}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <div className="mb-2 flex items-center justify-between">
        <h3 className="text-[15px] font-semibold text-text-heading">{t("notesTitle")}</h3>
        <span
          className={`text-[11px] font-medium transition-opacity duration-200 ${
            status === "idle" ? "opacity-0" : "opacity-100"
          } ${
            status === "saving"
              ? "text-text-muted"
              : status === "saved"
              ? "text-success"
              : status === "error"
              ? "text-danger"
              : ""
          }`}
        >
          {status === "saving" && t("notesSaving")}
          {status === "saved" && (
            <span className="flex items-center gap-1">
              <Check className="h-3 w-3" aria-hidden="true" /> {t("notesSaved")}
            </span>
          )}
          {status === "error" && t("notesFailed")}
        </span>
      </div>

      <textarea
        value={content}
        onChange={handleChange}
        placeholder={t("notesPlaceholder")}
        aria-label={t("notesTitle")}
        rows={5}
        className="focus-field w-full resize-none rounded-lg border border-border-strong bg-bg-surface px-3.5 py-3 text-base leading-relaxed text-text-body placeholder:text-text-muted lg:text-[14px]"
      />

      <p className="mt-1.5 text-[13px] text-text-muted">
        {t("notesPrivate")}
      </p>
    </div>
  );
}
