import { useTranslations } from "next-intl";
import type { ReviewItem, ReviewItemType } from "@/app/actions/review";
import type { CanonicalStatus } from "@/lib/content-status";
import type { AppRole } from "@/lib/types/roles";

/** What the person looking at the queue may do. The server checks it all again. */
export type Viewer = {
  id: string;
  role: AppRole;
  canRestore: boolean;
  /** Per collection: the queue mixes books and theses, and a right over one says nothing about the other. */
  can: Record<ReviewItemType, { write: boolean; assign: boolean }>;
};

/** Which part of the open list an item is, across two tables. */
export const itemKey = (item: Pick<ReviewItem, "id" | "type">) => `${item.type}-${item.id}`;

const STATUS_WORD: Record<CanonicalStatus, string> = {
  draft: "adm-word--plain",
  imported: "adm-word--plain",
  needs_review: "adm-word--wait",
  in_review: "adm-word--go",
  changes_requested: "adm-word--wait",
  verified: "adm-word--ok",
  scheduled: "adm-word--plain",
  published: "adm-word--plain",
  archived: "adm-word--plain",
};
export const statusWord = (status: CanonicalStatus) => `adm-word ${STATUS_WORD[status]}`;

export const hasAuthor = (item: ReviewItem) => Boolean(item.author) && item.author !== "Unknown";

/** The required fields a record still lacks, in the reader's language. */
export function useMissingFields(item: ReviewItem): string {
  const t = useTranslations("adminReview.checklist.fields");
  return item.quality.items
    .filter((c) => c.required && c.status === "missing")
    .map((c) => t(c.key))
    .join(", ");
}

/** Books store "Khmer" or "km", theses "km" or "km_en"; anything else is shown as it is. */
export function useLanguageName(): (stored: string | null) => string | null {
  const t = useTranslations("adminReview.languages");
  return (stored) => {
    if (!stored) return null;
    const value = stored.trim().toLowerCase();
    if (value === "km" || value === "khmer") return t("km");
    if (value === "en" || value === "english") return t("en");
    if (value === "km_en") return t("km_en");
    return stored;
  };
}
