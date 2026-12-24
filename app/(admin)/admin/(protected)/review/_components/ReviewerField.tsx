"use client";

import { useId, useState } from "react";
import { useTranslations } from "next-intl";
import type { ReviewItem, ReviewPerson } from "@/app/actions/review";
import SearchableSelect from "@/components/ui/search/SearchableSelect";

export default function ReviewerField({
  item,
  reviewers,
  canAssign,
  onAssign,
}: {
  item: ReviewItem;
  reviewers: ReviewPerson[];
  canAssign: boolean;
  onAssign: (reviewerId: string) => Promise<boolean>;
}) {
  const t = useTranslations("adminReview");
  const id = useId();
  // Shown while the server is still saving; null the rest of the time.
  const [saving, setSaving] = useState<string | null>(null);
  const current = item.assignedReviewer;

  if (!canAssign) {
    return (
      <div>
        <span className="adm-meta">{t("details.reviewer")}</span>
        <span>{current?.name ?? t("details.unassigned")}</span>
      </div>
    );
  }

  // Someone whose role changed since is no longer offered, but is still the reviewer.
  const people = current && !reviewers.some((r) => r.id === current.id) ? [current, ...reviewers] : reviewers;
  const value = saving ?? current?.id ?? "";
  const name = people.find((r) => r.id === value)?.name ?? t("details.unassigned");

  return (
    <div className="rev-pick">
      <label htmlFor={id} className="adm-meta">
        {t("details.reviewer")}
      </label>
      <SearchableSelect
        id={id}
        name="reviewer"
        chevron="down"
        value={value}
        onChange={async (next) => {
          // The menu closes under the keyboard's feet; give it back its button.
          document.getElementById(id)?.focus();
          if (next === value || saving !== null) return;
          setSaving(next);
          await onAssign(next);
          setSaving(null);
        }}
        options={[{ value: "", label: t("details.unassigned") }, ...people.map((r) => ({ value: r.id, label: r.name }))]}
        ariaLabel={`${t("details.reviewer")}: ${name}`}
        searchLabel={t("record.reviewerSearch")}
        searchPlaceholder={t("menuSearch")}
        noResultsText={t("menuNoResults")}
        menuClassName="rev-menu"
      />
    </div>
  );
}
