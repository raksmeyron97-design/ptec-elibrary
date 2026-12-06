// components/about/CommitteeOrgChart.tsx
//
// §2 of /about/committee: the committee's organisation chart, rebuilt from the
// college's printed poster as live HTML drawn from the published seats.
//
// Why not the poster image: a JPG is not searchable, not translatable, not
// readable by a screen reader, goes stale the day a person changes — and the
// reference copy carries a typo. This draws from the same groups the rest of
// the page uses, so it changes when the admin changes the committee.
//
// The poster's visual grammar, kept: a gold double frame on paper with the
// college seal as a faint watermark; the seal and the college's name in both
// scripts; the chart title in both scripts; then the people in tiers — each
// office-holder of the leadership group on a row of their own, every other
// group on one row — each with a framed portrait over Khmer name, English
// name, role in both languages, and qualification.
//
// SEMANTICS: a <figure> whose content is an ordered list of tiers, each
// holding a list of people, so a screen reader hears the hierarchy as nested
// lists. Every connector line is a CSS pseudo-element (.org-* in
// app/globals.css) — nothing decorative reaches the accessibility tree.
//
// Nothing here knows the words "Head" or "Deputy Head": tiers come from
// orgChartTiers(), which keys on the section's stored `layout`, never on role
// text. A server component with no island; the one client piece is the print
// button, rendered by the page.

import Image from "next/image";

import { Link } from "@/i18n/navigation";
import { localized, type AboutLocale } from "@/lib/about/format";
import { rosterProfilePath, type RosterGroup, type RosterPerson } from "@/lib/about/roster";
import { committeeInitials } from "@/lib/committee/public";
import { orgChartTiers } from "@/lib/committee/presentation";

/** Most people a tier may hold and still be drawn on ONE row with a bus line.
 *  Matches the poster's five across; a larger group wraps without a bus,
 *  because a bus drawn across a wrapped row points at nobody. */
export const ORG_CHART_ROW_MAX = 5;

export type OrgChartCopy = {
  collegeKm: string;
  collegeEn: string;
  titleKm: string;
  titleEn: string;
  caption: string;
  viewProfileOf: (name: string) => string;
  noPhoto: string;
};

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

  return (
    <figure id="committee-org-chart" className="org-chart">
      <div className="org-chart__frame">
        <div className="org-chart__paper">
          {/* The seal as a watermark — decoration only. */}
          <div aria-hidden="true" className="org-chart__watermark">
            <Image src="/logo.webp" alt="" fill sizes="36rem" className="object-contain" />
          </div>

          {/* The poster's header: both scripts, always — this replicates an
              official bilingual document, so it does not follow the locale. */}
          <div className="org-chart__header">
            <Image src="/logo.webp" alt="" width={64} height={64} className="org-chart__seal" />
            <div className="min-w-0">
              <p lang="km" className="org-chart__college-km about-wrap">
                {copy.collegeKm}
              </p>
              <p lang="en" className="org-chart__college-en about-wrap">
                {copy.collegeEn}
              </p>
            </div>
          </div>
          <p lang="km" className="org-chart__title-km about-wrap">
            {copy.titleKm}
          </p>
          <p lang="en" className="org-chart__title-en about-wrap">
            {copy.titleEn}
          </p>

          <ol className="org-chart__tiers">
            {tiers.map((tier) => {
              // The group's name is spoken, not drawn: the poster prints no
              // group labels, but a screen reader needs to know which group a
              // row of people is.
              const heading = localized(
                { km: tier.heading_km ?? "", en: tier.heading_en ?? "" },
                locale,
              );
              const bus = tier.people.length >= 2 && tier.people.length <= ORG_CHART_ROW_MAX;
              return (
                <li
                  key={tier.key}
                  className={`org-tier org-tier--${tier.layout}${bus ? " org-tier--bus" : ""}`}
                >
                  {heading && (
                    <span lang={heading.lang} className="sr-only">
                      {heading.text}
                    </span>
                  )}
                  <ul className="org-tier__people">
                    {tier.people.map((person) => (
                      <li key={person.id} className="org-tier__slot">
                        <OrgNode person={person} copy={copy} />
                      </li>
                    ))}
                  </ul>
                </li>
              );
            })}
          </ol>
        </div>
      </div>
      <figcaption className="org-chart__caption about-copy">{copy.caption}</figcaption>
    </figure>
  );
}

/**
 * One person, in the poster's order: Khmer name, English name, role in both
 * languages, qualification. The whole node is the link to the staff profile
 * when one exists — an overlay link carrying the person's name, so its focus
 * ring wraps the node and the text stays readable as text rather than being
 * flattened into one long link name.
 */
function OrgNode({ person, copy }: { person: RosterPerson; copy: OrgChartCopy }) {
  const href = rosterProfilePath(person);
  const nameKm = person.name_km?.trim();
  const nameEn = person.name_en?.trim();
  const roleKm = person.headline_km?.trim();
  const roleEn = person.headline_en?.trim();
  const displayName = nameEn || nameKm || "";

  return (
    <div className="org-node">
      <div className="org-node__photo">
        {person.photo_url ? (
          <Image
            src={person.photo_url}
            alt={person.photo_alt ?? ""}
            fill
            sizes="(min-width: 768px) 10rem, 40vw"
            className="object-cover object-top"
          />
        ) : (
          <div className="org-node__monogram">
            <span aria-hidden="true">{committeeInitials(person)}</span>
            <span className="sr-only">{copy.noPhoto}</span>
          </div>
        )}
      </div>
      {nameKm && (
        <p lang="km" className="org-node__name-km about-wrap">
          {nameKm}
        </p>
      )}
      {nameEn && nameEn !== nameKm && (
        <p lang="en" className="org-node__name-en about-wrap">
          {nameEn}
        </p>
      )}
      {roleKm && (
        <p lang="km" className="org-node__role about-wrap">
          {roleKm}
        </p>
      )}
      {roleEn && roleEn !== roleKm && (
        <p lang="en" className="org-node__role org-node__role--en about-wrap">
          {roleEn}
        </p>
      )}
      {person.detail && <p className="org-node__detail about-wrap">{person.detail}</p>}
      {href && (
        <Link href={href} className="org-node__link">
          <span className="sr-only">{copy.viewProfileOf(displayName)}</span>
        </Link>
      )}
    </div>
  );
}
