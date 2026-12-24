"use client";

import { useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { Check, ChevronDown } from "lucide-react";
import EbookCover from "@/components/admin/ebooks/EbookCover";
import { ButtonBusy } from "@/components/admin/kit/form";
import { EBOOKS_DUPLICATES_PATH } from "@/lib/admin/ebooks-url";
import type { DuplicateMatch } from "@/lib/books/duplicate-detection/signals";
import type { DuplicateCheckSnapshot } from "./use-duplicate-check";

/**
 * What the librarian is told about the collection, before anything is uploaded.
 *
 * THREE STATES, THREE MEANINGS. The panel is deliberately not one warning with
 * a variable colour:
 *
 *   * BLOCKED — an identifier says this is the same object. The save is
 *     refused server-side regardless of what this component renders, so the
 *     panel's job is to explain and to offer the existing record.
 *   * STRONG — the same work, on the balance of title/author/year evidence.
 *     Actionable, never blocking, and "this is a different edition" is a real
 *     answer the form carries through to the save.
 *   * POSSIBLE — worth a glance. One line, no ceremony.
 *
 * It also renders the two states most duplicate UIs forget: "we are still
 * looking" and "we could not look". A silent panel after a failed check reads
 * as a clean result, which is the one lie a duplicate gate must not tell.
 *
 * No string in this file is hard-coded English — every label comes through
 * next-intl, and the detector emits reason CODES precisely so this is possible.
 */

export type DuplicateOverride = { acknowledgedBookId: string; reason: string } | null;

function MatchRow({ match, showReasons }: { match: DuplicateMatch; showReasons: boolean }) {
  const t = useTranslations("adminUpload.duplicates");
  const statusKey =
    match.status === "pending_review"
      ? "pending"
      : match.status === "archived"
        ? "archived"
        : match.isPublished
          ? "published"
          : "draft";

  return (
    <li className="bkf-dup">
      <EbookCover coverUrl={match.coverUrl} title={match.title} className="h-[70px] w-[50px]" />
      <div>
        <p className="adm-title">{match.title}</p>
        <p className="adm-meta">
          {[match.author, match.year ? String(match.year) : null, match.isbn]
            .filter(Boolean)
            .join(" · ") || t("noMetadata")}
        </p>
        <p className="adm-meta">
          {t(`status.${statusKey}` as "status.published")} · {t("similarity", { score: match.score })}
        </p>
        {showReasons && match.reasons.length > 0 && (
          <ul className="adm-meta flex flex-wrap gap-x-4">
            {match.reasons.map((reason) => (
              <li key={reason} className={reason.startsWith("different") ? "adm-word--go" : undefined}>
                {t(`reason.${reason}` as "reason.sameIsbn")}
              </li>
            ))}
          </ul>
        )}
        <div className="flex flex-wrap gap-x-5">
          <Link href={`/admin/edit/${match.bookId}`} className="adm-link">
            {t("openRecord")}
          </Link>
          {match.slug && match.isPublished && (
            <a
              href={`/books/${match.slug}`}
              target="_blank"
              rel="noopener noreferrer"
              className="adm-link"
            >
              {t("viewPublic")}
            </a>
          )}
        </div>
      </div>
    </li>
  );
}

export default function DuplicateAlert({
  snapshot,
  override,
  onOverrideChange,
  className = "",
}: {
  snapshot: DuplicateCheckSnapshot;
  /** The acknowledgement carried to the server, when the librarian says the
   *  blocking match is a different edition. */
  override: DuplicateOverride;
  onOverrideChange: (next: DuplicateOverride) => void;
  className?: string;
}) {
  const t = useTranslations("adminUpload.duplicates");
  const [expanded, setExpanded] = useState(false);

  if (snapshot.state === "idle") return null;

  if (snapshot.state === "checking") {
    return (
      <p role="status" className={`adm-meta flex items-center gap-2 ${className}`}>
        <ButtonBusy label={t("checking")} />
      </p>
    );
  }

  if (snapshot.state === "error" || !snapshot.result) {
    return (
      <div role="alert" className={`af-note af-note--wait ${className}`}>
        <p className="af-note-title">{t("unavailable.title")}</p>
        <p>{t("unavailable.body")}</p>
        {snapshot.error && <p className="adm-meta">{snapshot.error}</p>}
      </div>
    );
  }

  const { matches, top, blocked } = snapshot.result;

  if (!top) {
    return (
      <p role="status" className={`adm-meta flex items-center gap-2 ${className}`}>
        <Check className="h-4 w-4 shrink-0 text-success" aria-hidden="true" />
        {t("clean")}
      </p>
    );
  }

  const strong = top.confidence === "high";
  const overridable = blocked && !top.signals.includes("content_hash");
  const overrideActive = Boolean(override && override.acknowledgedBookId === top.bookId);

  const headline = blocked
    ? top.signals.includes("content_hash")
      ? t("blocked.file")
      : t("blocked.isbn")
    : strong
      ? t("strong.lead")
      : t("possible.lead");

  const title = blocked ? t("blocked.title") : strong ? t("strong.title") : t("possible.title");

  return (
    <section
      // A block is an assertive interruption; a warning is not. Announcing
      // every debounced "possible duplicate" over a screen reader while the
      // librarian is still typing the title would make the form unusable.
      role={blocked ? "alert" : "status"}
      aria-live={blocked ? "assertive" : "polite"}
      className={`af-note ${blocked ? "af-note--bad" : strong ? "af-note--wait" : ""} ${className}`}
    >
      <p className="af-note-title">{title}</p>
      <p>
        {headline}
        {!blocked && ` ${t("matchCount", { count: matches.length })} · ${t("similarity", { score: top.score })}`}
      </p>

      {/* Same title is not the same book. Said once, where the decision is
          made, rather than left for the librarian to remember. */}
      {!blocked && top.reasons.some((r) => r.startsWith("different")) && (
        <p className="adm-meta">{t("editionNote")}</p>
      )}

      <ul>
        {expanded ? (
          matches.map((match) => <MatchRow key={match.bookId} match={match} showReasons />)
        ) : (
          <MatchRow match={top} showReasons={blocked || strong} />
        )}
      </ul>

      <div className="flex flex-wrap items-center gap-x-5">
        <button
          type="button"
          onClick={() => setExpanded((value) => !value)}
          aria-expanded={expanded}
          className="adm-link"
        >
          <ChevronDown className={expanded ? "rotate-180" : undefined} aria-hidden="true" />
          {expanded ? t("collapse") : t("expand", { count: matches.length })}
        </button>
        <Link href={EBOOKS_DUPLICATES_PATH} className="adm-link">
          {t("reviewQueue")}
        </Link>
      </div>

      {/* The override. Only ever offered for an ISBN collision: a byte-identical
          PDF has no second record to make, and the server refuses that one
          whatever this component renders. */}
      {overridable && (
        <label className="af-choice mt-1">
          <input
            type="checkbox"
            checked={overrideActive}
            onChange={(event) =>
              onOverrideChange(
                event.target.checked
                  ? { acknowledgedBookId: top.bookId, reason: "different_edition" }
                  : null,
              )
            }
          />
          <span>
            <b>{t("override.label")}</b>
            <small>{t("override.hint")}</small>
          </span>
        </label>
      )}
      {overrideActive && <p className="adm-word--wait">{t("override.active")}</p>}
    </section>
  );
}
