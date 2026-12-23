"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Check } from "lucide-react";

import { ConfirmDialog } from "@/components/admin/kit";
import { Switch } from "@/components/admin/kit/form";
import type { PublicationReviewItem, PublicationReviewResult } from "@/lib/publications/review";
import { LINK, MUTED, PANEL, SECTION_TITLE } from "../../../journals/_components/styles";

export const FACTS = ["title", "authors", "journal", "abstract", "keywords", "doi", "fullText"] as const;
export type Fact = (typeof FACTS)[number];

/**
 * Whether readers can open the article, and the checks behind it: the same
 * buildPublicationReview() the server runs when it is published. Everything it
 * found is a link to its field.
 */
export default function PublishPanel({
  review,
  has,
  quiet,
  isPublished,
  isSaved,
  dirty,
  busy,
  error,
  onPublish,
  onUnpublish,
  onGoTo,
}: {
  review: PublicationReviewResult;
  /** What the article already has. */
  has: readonly Fact[];
  /** A new article nobody has started to fill in has nothing wrong with it yet. */
  quiet: boolean;
  isPublished: boolean;
  isSaved: boolean;
  dirty: boolean;
  busy: boolean;
  error: string | null;
  onPublish: () => void;
  onUnpublish: () => void;
  onGoTo: (item: PublicationReviewItem) => void;
}) {
  const t = useTranslations("adminArticles.form");
  const ta = useTranslations("adminArticles");
  const tj = useTranslations("adminJournals");
  const [confirming, setConfirming] = useState(false);

  const helpful = [...review.warnings, ...review.recommendations];
  const blocked = review.errors.length > 0;
  // Publishing reads the saved article, so what is on screen must be saved first.
  const waiting = isPublished ? null : !isSaved ? t("saveFirst") : dirty ? t("saveChangesFirst") : blocked ? t("fixFirst") : null;

  const list = (items: PublicationReviewItem[], ring: string) => (
    <ul className="mt-2">
      {items.map((item, i) => (
        <li key={`${item.code}-${i}`}>
          <button
            type="button"
            onClick={() => onGoTo(item)}
            className={`${LINK} flex min-h-11 w-full cursor-pointer items-center gap-2.5 py-1 text-left text-sm sm:min-h-9 [&:lang(km)]:leading-[1.75]`}
          >
            <span className={`h-2.5 w-2.5 shrink-0 rounded-full border-2 ${ring}`} aria-hidden="true" />
            {t(`check.${item.code}`, item.values)}
          </button>
        </li>
      ))}
    </ul>
  );

  return (
    <aside className="grid min-w-0 gap-5 md:max-xl:grid-cols-2 md:max-xl:items-start">
      <section aria-labelledby="article-visibility" className={`${PANEL} p-5`}>
        <h2 id="article-visibility" className={SECTION_TITLE}>
          {t("visibility")}
        </h2>
        <div className="mt-3">
          <Switch
            variant="row"
            checked={isPublished}
            onChange={(on) => (on ? onPublish() : setConfirming(true))}
            label={tj("fieldPublished")}
            description={waiting ?? (isPublished ? tj("fieldPublishedHint") : t("hiddenHint"))}
            disabled={busy || waiting !== null}
          />
        </div>
        {error && (
          <p role="alert" className="mt-3 text-sm leading-6 text-danger-text [&:lang(km)]:leading-[1.75]">
            {error}
          </p>
        )}
      </section>

      <section aria-labelledby="article-checks" className={`${PANEL} p-5`}>
        <h2 id="article-checks" className={SECTION_TITLE}>
          {t("checks")}
        </h2>
        {quiet ? (
          <p className={`mt-1.5 ${MUTED}`}>{t("checksStart")}</p>
        ) : (
          <>
            <p className={`mt-1.5 ${MUTED}`}>
              {blocked ? t("blocked", { count: review.errors.length }) : t("notBlocked")}
              {!blocked && helpful.length > 0 && <> {t("wouldHelp", { count: helpful.length })}</>}
            </p>
            {blocked && list(review.errors, "border-danger bg-danger")}
            {blocked && helpful.length > 0 && <p className={`mt-3 border-t border-divider pt-3 ${MUTED}`}>{t("wouldHelp", { count: helpful.length })}</p>}
            {helpful.length > 0 && list(helpful, "border-warning")}
            {has.length > 0 && (
              <ul className="mt-3 space-y-1.5 border-t border-divider pt-3 text-sm leading-6 text-text-body [&:lang(km)]:leading-[1.75]">
                {has.map((fact) => (
                  <li key={fact} className="flex items-start gap-2.5">
                    <Check className="mt-1 h-4 w-4 shrink-0 text-success" aria-hidden="true" />
                    {t(`has.${fact}`)}
                  </li>
                ))}
              </ul>
            )}
          </>
        )}
      </section>

      <ConfirmDialog
        open={confirming}
        title={t("unpublishTitle")}
        description={t("unpublishBody")}
        confirmLabel={ta("unpublish")}
        cancelLabel={tj("cancel")}
        onCancel={() => setConfirming(false)}
        onConfirm={() => {
          setConfirming(false);
          onUnpublish();
        }}
      />
    </aside>
  );
}
