import type { ReviewStatus } from "@/lib/catalogs/review";

/** The colour of a review state. The state itself is always written out. */
export const REVIEW_WORD: Record<ReviewStatus, string> = {
  needs_review: "adm-word--wait",
  in_review: "adm-word--go",
  verified: "adm-word--ok",
  blocked: "adm-word--bad",
};
