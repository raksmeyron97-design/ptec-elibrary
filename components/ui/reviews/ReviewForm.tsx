"use client";

import { useRef, useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Star } from "lucide-react";
import { submitReview } from "@/app/actions/reviews";

type ReviewFormProps = {
  bookId: string;
  bookSlug: string;
  existingRating?: number;
  existingContent?: string | null;
};

/** The reader's own review, on the book page (styles: app/book-page.css). */
export default function ReviewForm({ bookId, bookSlug, existingRating, existingContent }: ReviewFormProps) {
  const t = useTranslations("bookDetail.review");
  const [hovered, setHovered] = useState(0);
  const [selected, setSelected] = useState(existingRating ?? 0);
  const [result, setResult] = useState<{ success: boolean; error?: string } | null>(null);
  const [isPending, startTransition] = useTransition();
  const formRef = useRef<HTMLFormElement>(null);
  const isEdit = !!existingRating;
  const shown = hovered || selected;

  function handleSubmit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const formData = new FormData(e.currentTarget);
    startTransition(async () => {
      const res = await submitReview(bookId, bookSlug, formData);
      setResult(res);
      if (res.success && !isEdit) {
        formRef.current?.reset();
        setSelected(0);
      }
    });
  }

  return (
    <form ref={formRef} onSubmit={handleSubmit} className="bkp-review-form">
      <h3>{isEdit ? t("update") : t("write")}</h3>
      {/* Radios, so the arrow keys move between the stars. */}
      <fieldset onMouseLeave={() => setHovered(0)}>
        <legend className="sr-only">{t("rating")}</legend>
        {[1, 2, 3, 4, 5].map((n) => (
          <label key={n} onMouseEnter={() => setHovered(n)} data-on={n <= shown ? "" : undefined}>
            <input
              type="radio"
              name="rating"
              value={n}
              required
              checked={selected === n}
              onChange={() => setSelected(n)}
              className="sr-only"
            />
            <span className="sr-only">{t("star", { n })}</span>
            <Star aria-hidden="true" />
          </label>
        ))}
      </fieldset>
      <textarea
        name="content"
        rows={4}
        maxLength={2000}
        defaultValue={existingContent ?? ""}
        aria-label={t("text")}
        placeholder={t("placeholder")}
        className="bkp-text"
      />
      {result && (
        <p role={result.success ? "status" : "alert"} className={result.success ? "bkp-good" : "bkp-bad"}>
          {result.success ? (isEdit ? t("saved") : t("sent")) : result.error}
        </p>
      )}
      <button type="submit" disabled={isPending || selected === 0} className="bkp-primary">
        {isPending ? t("sending") : isEdit ? t("save") : t("send")}
      </button>
    </form>
  );
}
