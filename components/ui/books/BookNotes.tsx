"use client";

import { useState, useCallback, useRef } from "react";
import { saveBookNote } from "@/app/actions/book-notes";
import Link from "next/link";
import { Lock } from "lucide-react";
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
        <h3>{t("notesTitle")}</h3>
        <Link
          href={`/auth/login?callbackUrl=${locale === "km" ? "/km" : ""}/books/${bookSlug}`}
          className="bkp-link"
        >
          {t("notesSignIn")}
        </Link>
      </div>
    );
  }

  return (
    <div>
      <h3>{t("notesTitle")}</h3>
      <p className="bkp-small bkp-private">
        <Lock aria-hidden="true" />
        {t("notesPrivate")}
        <span role="status" className={status === "error" ? "bkp-bad" : status === "saved" ? "bkp-good" : undefined}>
          {status === "saving" && t("notesSaving")}
          {status === "saved" && t("notesSaved")}
          {status === "error" && t("notesFailed")}
        </span>
      </p>

      <textarea
        value={content}
        onChange={handleChange}
        placeholder={t("notesPlaceholder")}
        aria-label={t("notesTitle")}
        rows={6}
        className="bkp-text"
      />
    </div>
  );
}
