/**
 * The review workspace (/admin/catalogs/review/[id]) embeds this editor rather
 * than a second one. With `review` set, the save bar carries the queue's
 * controls — Previous, Skip, Save, Save & next, Verify & next — and the side
 * panel opens with the review context. Without it, nothing here changes.
 *
 * The editor still owns the save: "Save & next" and "Verify & next" submit the
 * ordinary form (updateCatalogBook, Koha first) when something changed, and
 * call `after` ONLY once that save succeeded — or at once when nothing changed.
 * `after` does the review transition and the navigation, and returns an error
 * message to show instead when either is refused; the page then stays put.
 */
export type EditorReview = {
  backHref: string;
  backLabel: string;
  /** Replaces the page's subtitle: which queue, and where in it. */
  subtitle: string;
  panel: React.ReactNode;
  prevHref: string | null;
  nextHref: string | null;
  /** Set when someone else holds the record: the forward actions explain why they are off. */
  holdNotice: string | null;
  canVerify: boolean;
  /**
   * `version` is the review row's version after this save's own provenance
   * write, when there was one — the review step must use it, or the page's own
   * write reads as someone else's change.
   */
  after: (intent: "next" | "verify", version?: number) => Promise<string | null>;
  /** Told the review row's version after any save that wrote provenance, so later presses use it. */
  onVersion?: (version: number) => void;
  /** The review queue — Khmer opens the ISBN-less fallbacks on arrival. */
  queue?: "km" | "en" | null;
};

export type ReviewIntent = "save" | "next" | "verify";

/** The submit button pressed says which: it is posted under this name. */
export const REVIEW_INTENT_FIELD = "review_intent";
