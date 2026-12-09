// components/about/CommitteeOrgChart.tsx
//
// The organisation chart on /about/committee: one quiet panel (1px border,
// 12px radius) drawing the committee the way the college publishes it —
// the leadership office-holders one under another, then a connector that
// splits into one column per group, each a list of small avatar rows.
//
//   Chair        96px round portrait, role in both languages, name
//      │
//   Vice Chair   80px — every further leadership office-holder
//      │
//   ┌──┴──┐
//   group  group  …   44px avatar · name · other-script name · role
//
// The tiers come from orgChartTiers() (lib/committee/presentation.ts), which
// keys on `layout`, never on the text of a role: a rule that recognised
// "Chair" would recognise nothing on /km. The tiers are an ordered list of
// lists, so the hierarchy is readable with the lines stripped away — the
// connectors are decoration (pseudo-elements, md and up).
//
// The title is printed in BOTH scripts on either locale: it reproduces the
// college's own bilingual document. Each person's node carries one overlay
// link to their staff profile, named for the person.
//
// `#committee-org-chart` is the print target of "Print or save the chart as
// PDF" (PrintPageAction isolates it), so this panel must print on its own.

import Image from "next/image";

import { Link } from "@/i18n/navigation";
import { localized, type AboutLocale } from "@/lib/about/format";
import {
  rosterHeadline,
  rosterName,
  rosterProfilePath,
  type RosterGroup,
  type RosterPerson,
} from "@/lib/about/roster";
import { committeeInitials } from "@/lib/committee/public";
import { orgChartTiers } from "@/lib/committee/presentation";
import { GOLD } from "./primitives";

export type OrgChartCopy = {
  titleKm: string;
  titleEn: string;
  caption: string;
  count: (count: number) => string;
  viewProfileOf: (name: string) => string;
  noPhoto: string;
};

/** A vertical connector below a node, centred — md and up only. */
const STEM = "chart:after:absolute chart:after:left-1/2 chart:after:top-full chart:after:h-7 chart:after:w-px chart:after:bg-border-strong";

export default function CommitteeOrgChart({
  groups,
  locale,
  copy,
}: {
  groups: RosterGroup[];
  locale: AboutLocale;
  copy: OrgChartCopy;
}) {
  const tiers = orgChartTiers(groups);
  const leaders = tiers.filter((tier) => tier.layout === "leadership");
  const columns = tiers.filter((tier) => tier.layout !== "leadership");
  const columnGrid =
    columns.length >= 3 ? "chart:grid-cols-3" : columns.length === 2 ? "chart:grid-cols-2" : "";

  return (
    <figure id="committee-org-chart">
      <div className="rounded-xl border border-divider bg-bg-surface px-5 py-7 sm:px-8 sm:py-9">
        <p lang="km" className="about-wrap text-center font-kh text-[14px] leading-[1.8] text-text-body">
          {copy.titleKm}
        </p>
        <p lang="en" className="about-wrap mt-0.5 text-center text-[13px] text-text-muted">
          {copy.titleEn}
        </p>

        <ol className={`mt-8 grid gap-y-7 ${columnGrid}`}>
          {leaders.map((tier, index) => (
            <li
              key={tier.key}
              data-org-tier="leadership"
              className="chart:col-span-full flex justify-center"
            >
              {tier.people.map((person) => (
                <LeaderNode
                  key={person.id}
                  person={person}
                  locale={locale}
                  copy={copy}
                  size={index === 0 ? "lg" : "md"}
                  // A stem joins this node to the next tier, if there is one.
                  stem={index < leaders.length - 1 || columns.length > 0}
                />
              ))}
            </li>
          ))}

          {columns.map((tier, index) => {
            const heading = localized({ km: tier.heading_km ?? "", en: tier.heading_en ?? "" }, locale);
            const other = localized(
              { km: tier.heading_km ?? "", en: tier.heading_en ?? "" },
              locale === "km" ? "en" : "km",
            );
            // The bar that splits the stem into columns: from this column's
            // centre to its neighbour's, so together they span first → last.
            const bar =
              leaders.length === 0 || columns.length < 2
                ? ""
                : index === 0
                  ? "chart:before:left-1/2 chart:before:right-0"
                  : index === columns.length - 1
                    ? "chart:before:left-0 chart:before:right-1/2"
                    : "chart:before:left-0 chart:before:right-0";
            return (
              <li
                key={tier.key}
                data-org-tier={tier.layout}
                className={`relative min-w-0 chart:px-4 chart:pt-7 ${
                  columns.length === 1 ? "chart:w-full chart:max-w-sm chart:justify-self-center " : ""
                }${
                  leaders.length > 0
                    ? `chart:after:absolute chart:after:left-1/2 chart:after:top-0 chart:after:h-7 chart:after:w-px chart:after:bg-border-strong ${
                        bar ? `chart:before:absolute chart:before:top-0 chart:before:h-px chart:before:bg-border-strong ${bar}` : ""
                      }`
                    : ""
                }`}
              >
                <div className="border-t border-divider pt-3 chart:border-t-0 chart:pt-0">
                  {heading && (
                    <p lang={heading.lang} className="about-title about-wrap text-[15px] font-semibold leading-[1.5] text-brand">
                      {heading.text}
                    </p>
                  )}
                  <p className="about-wrap text-[13px] text-text-muted">
                    {other && other.lang !== heading?.lang && (
                      <>
                        <span lang={other.lang}>{other.text}</span>
                        <span aria-hidden="true"> · </span>
                      </>
                    )}
                    {copy.count(tier.people.length)}
                  </p>
                </div>
                <ul className="mt-3 space-y-1">
                  {tier.people.map((person) => (
                    <li key={person.id}>
                      <MemberRow person={person} locale={locale} copy={copy} />
                    </li>
                  ))}
                </ul>
              </li>
            );
          })}
        </ol>
      </div>
      <figcaption className="about-copy mt-3 text-[13px] text-text-muted">{copy.caption}</figcaption>
    </figure>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Nodes
   ──────────────────────────────────────────────────────────────────────────── */

function Avatar({
  person,
  copy,
  className,
  sizes,
  markClassName,
}: {
  person: RosterPerson;
  copy: OrgChartCopy;
  className: string;
  sizes: string;
  markClassName: string;
}) {
  return (
    <span className={`relative block shrink-0 overflow-hidden rounded-full bg-surface-brand-soft ${className}`}>
      {person.photo_url ? (
        <Image
          src={person.photo_url}
          alt={person.photo_alt ?? ""}
          fill
          sizes={sizes}
          className="object-cover object-top"
        />
      ) : (
        <span className="flex size-full items-center justify-center">
          <span aria-hidden="true" className={`font-record font-semibold text-brand ${markClassName}`}>
            {committeeInitials(person)}
          </span>
          <span className="sr-only">{copy.noPhoto}</span>
        </span>
      )}
    </span>
  );
}

/** The one link on a node: stretched over it, named for the person, so its
 *  focus ring wraps the node and the text stays readable as text. */
function ProfileOverlay({ person, locale, copy }: { person: RosterPerson; locale: AboutLocale; copy: OrgChartCopy }) {
  const href = rosterProfilePath(person);
  if (!href) return null;
  const displayName = rosterName(person, locale)?.primary.text ?? (person.name_en || person.name_km);
  return (
    <Link href={href} className="absolute inset-0 rounded-lg">
      <span className="sr-only">{copy.viewProfileOf(displayName)}</span>
    </Link>
  );
}

function LeaderNode({
  person,
  locale,
  copy,
  size,
  stem,
}: {
  person: RosterPerson;
  locale: AboutLocale;
  copy: OrgChartCopy;
  size: "lg" | "md";
  stem: boolean;
}) {
  const name = rosterName(person, locale);
  const role = rosterHeadline(person, locale);
  const roleOther = rosterHeadline(person, role?.lang === "km" ? "en" : "km");
  return (
    <div
      data-org-node
      className={`relative flex max-w-xs flex-col items-center rounded-lg px-3 py-1 text-center hover:bg-paper ${stem ? STEM : ""}`}
    >
      <Avatar
        person={person}
        copy={copy}
        className={size === "lg" ? "size-24" : "size-20"}
        sizes={size === "lg" ? "96px" : "80px"}
        markClassName={size === "lg" ? "text-[30px]" : "text-[26px]"}
      />
      {role && (
        <p className={`about-wrap mt-3 text-[13px] font-semibold leading-[1.6] ${GOLD}`}>
          <span lang={role.lang}>{role.text}</span>
          {roleOther && roleOther.lang !== role.lang && roleOther.text !== role.text && (
            <>
              <span aria-hidden="true"> · </span>
              <span lang={roleOther.lang}>{roleOther.text}</span>
            </>
          )}
        </p>
      )}
      {name && (
        <>
          <p
            lang={name.primary.lang}
            className={`about-title about-wrap mt-0.5 font-record font-semibold leading-[1.3] text-brand ${
              size === "lg" ? "text-[20px]" : "text-[18px]"
            }`}
          >
            {name.primary.text}
          </p>
          {name.secondary && (
            <p lang={name.secondary.lang} className="about-wrap text-[13px] text-text-body">
              {name.secondary.text}
            </p>
          )}
        </>
      )}
      {person.detail && <p className="about-wrap mt-1 text-[12px] leading-[1.6] text-text-muted">{person.detail}</p>}
      <ProfileOverlay person={person} locale={locale} copy={copy} />
    </div>
  );
}

function MemberRow({ person, locale, copy }: { person: RosterPerson; locale: AboutLocale; copy: OrgChartCopy }) {
  const name = rosterName(person, locale);
  const role = rosterHeadline(person, locale);
  return (
    <div data-org-node className="relative flex items-center gap-3 rounded-lg py-1.5 pr-2 hover:bg-paper">
      <Avatar person={person} copy={copy} className="size-11" sizes="44px" markClassName="text-[15px]" />
      <span className="min-w-0">
        {name && (
          <span lang={name.primary.lang} className="about-wrap block text-[14px] font-semibold leading-[1.5] text-text-heading">
            {name.primary.text}
          </span>
        )}
        <span className="about-wrap block text-[12.5px] leading-[1.6] text-text-muted">
          {name?.secondary && <span lang={name.secondary.lang}>{name.secondary.text}</span>}
          {name?.secondary && role && <span aria-hidden="true"> · </span>}
          {role && <span lang={role.lang}>{role.text}</span>}
        </span>
      </span>
      <ProfileOverlay person={person} locale={locale} copy={copy} />
    </div>
  );
}
