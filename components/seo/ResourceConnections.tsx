import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import {
  hubLinkLabel,
  resolveAuthorLinks,
  resolveSubjectLinks,
} from "@/lib/resources/connections";

/**
 * The "what is this connected to" block on a resource detail page: the subject
 * it belongs to, and the people who wrote it, as links to their entity hubs.
 *
 * ── Why a resource page needs this ───────────────────────────────────────────
 *
 * Before V2 no resource detail page linked to a subject or an author page at
 * all (docs/SEO-V2-AUDIT.md F-4). The library rendered the category as a badge
 * and the byline as plain text, so the topic and entity layers had no inbound
 * links from the resources they describe — the knowledge graph existed in the
 * database and nowhere in the HTML.
 *
 * ── What it will NOT render ──────────────────────────────────────────────────
 *
 * Nothing, when nothing resolves. lib/resources/connections.ts returns a link
 * only for a hub page that actually has resources on it, so an unrecognised
 * byline or an empty subject degrades to this component rendering null rather
 * than to a dead link or an empty heading. It never invents a relationship,
 * and it never repeats information the page has not already stated.
 */
export default async function ResourceConnections({
  locale,
  subjectNames = [],
  authorNames = [],
  className,
  variant = "default",
  headingClassName,
}: {
  locale: string;
  /** The record's subject name(s) — one for a book or thesis, several for a
   *  publication. Unmatched names are dropped, not rendered as dead text. */
  subjectNames?: readonly (string | null | undefined)[];
  /** Verified author names — pass [] when the author is unknown. */
  authorNames?: readonly (string | null | undefined)[];
  className?: string;
  /** "plain": the book page's sentence-case section heading and soft chips —
   *  uppercase tracking labels do not work for Khmer. */
  variant?: "default" | "plain" | "links";
  /** "links": the heading's classes — the host page's own section heading. */
  headingClassName?: string;
}) {
  const [subjects, authors, t, tAuthors] = await Promise.all([
    resolveSubjectLinks(subjectNames),
    resolveAuthorLinks(authorNames),
    getTranslations({ locale, namespace: "subjects" }),
    getTranslations({ locale, namespace: "authors" }),
  ]);

  if (subjects.length === 0 && authors.length === 0) return null;

  return (
    <section
      aria-labelledby="resource-connections"
      className={className ?? "mt-10 border-t border-divider pt-6"}
    >
      {/* Neutral heading: this block mixes subjects and people, so it cannot
          borrow the subject page's "Related subjects". */}
      <h2
        id="resource-connections"
        className={
          variant === "links"
            ? (headingClassName ??
              "text-[18px] font-semibold text-text-heading")
            : variant === "plain"
              ? "text-[18px] font-semibold text-text-heading"
              : "text-[12px] font-bold uppercase tracking-[0.14em] text-text-muted"
        }
      >
        {t("connectionsHeading")}
      </h2>
      {variant === "links" ? (
        // A plain list, one hub per row: what it is, then the link. The
        // thesis record page draws no chips or cards.
        <ul className="mt-2">
          {[
            ...subjects.map((subject) => ({
              href: subject.href,
              label: hubLinkLabel(subject, locale),
              kind: t("eyebrow"),
            })),
            ...authors.map((author) => ({
              href: author.href,
              label: author.name,
              kind: tAuthors("eyebrow"),
            })),
          ].map((item) => (
            <li
              key={item.href}
              className="border-b border-divider py-3 text-[14.5px] leading-[1.6] last:border-b-0"
            >
              <span className="text-text-muted">{item.kind} · </span>
              <Link
                href={item.href}
                className="focus-field rounded-sm font-medium text-brand hover:underline"
              >
                {item.label}
              </Link>
            </li>
          ))}
        </ul>
      ) : (
        <div
          className={`flex flex-wrap gap-2 ${variant === "plain" ? "mt-4" : "mt-3"}`}
        >
          {subjects.map((subject) => (
            <ConnectionChip
              key={subject.href}
              href={subject.href}
              label={hubLinkLabel(subject, locale)}
              kind={t("eyebrow")}
              plain={variant === "plain"}
            />
          ))}
          {authors.map((author) => (
            <ConnectionChip
              key={author.href}
              href={author.href}
              label={author.name}
              kind={tAuthors("eyebrow")}
              plain={variant === "plain"}
            />
          ))}
        </div>
      )}
    </section>
  );
}

function ConnectionChip({
  href,
  label,
  kind,
  plain = false,
}: {
  href: string;
  label: string;
  kind?: string;
  plain?: boolean;
}) {
  if (plain) {
    return (
      <Link
        href={href}
        className="focus-field inline-flex min-h-9 items-center gap-1.5 rounded-full bg-brand/8 px-3 py-1.5 text-[13px] text-brand transition-colors hover:bg-brand/15"
      >
        {kind && <span className="text-text-muted">{kind} ·</span>}
        {label}
      </Link>
    );
  }
  return (
    <Link
      href={href}
      className="focus-field inline-flex items-center gap-2 rounded-full border border-divider bg-bg-surface px-3.5 py-1.5 text-[13px] font-semibold text-text-body transition-colors hover:border-brand/40 hover:text-brand"
    >
      {kind && (
        <span className="text-[10.5px] font-bold uppercase tracking-[0.1em] text-text-muted">
          {kind}
        </span>
      )}
      {label}
    </Link>
  );
}
