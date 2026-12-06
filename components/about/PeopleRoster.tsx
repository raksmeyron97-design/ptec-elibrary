// components/about/PeopleRoster.tsx
//
// The About section's people roster, shared by /about/team and
// /about/committee: one panel per group, in order, each headed by a solid navy
// band naming the group and holding its people as small portrait cards.
//
// Plain and institutional on purpose — the pattern a reader already knows from
// the college's own directories: a band names the group, a white panel holds
// the people, a card is a portrait, a name, a headline and a link. Structure
// is carried by the ORDER of the panels and by which one the leadership
// occupies (first, its cards centred and a little larger), not by decoration.
// Nothing here animates.
//
// A SERVER component with no interactive island: the page is a roster, so
// there is nothing to hydrate and nothing a reader has to click before they
// can read it.
//
// It draws the neutral shape in lib/about/roster.ts, never a page's own rows.
// Each page's adapter (lib/team/roster.ts, lib/committee/roster.ts) decides
// what its rows mean on a card — so nothing here knows whether it is showing
// staff or a committee, and nothing here knows the words "Head" or "Deputy
// Head": the treatment keys on `group.layout`, never on the text of a role,
// because a rule that recognised "Chair" would recognise nothing on /km.
//
// Every field is optional except the name, and each one is simply absent when
// the library has not supplied it: no "N/A", no placeholder portrait of a
// stranger, no invented qualification.

import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { ArrowRight, Landmark, Users } from "lucide-react";

import { Link } from "@/i18n/navigation";
import type { AboutLocale } from "@/lib/about/format";
import {
  rosterGroupAnchor,
  rosterGroupDescription,
  rosterGroupHeading,
  rosterHeadline,
  rosterName,
  rosterNote,
  rosterProfilePath,
  type RosterGroup,
  type RosterPerson,
} from "@/lib/about/roster";
// The honorific-aware monogram rule. It lives with the committee because the
// committee's plaque data is what exposed it, but it reads only the two name
// fields every roster person has.
import { committeeInitials } from "@/lib/committee/public";

export type RosterLabels = {
  unsectioned: string;
  count: (count: number) => string;
  role: string;
  position: string;
  note: string;
  education: string;
  viewProfile: string;
  viewProfileOf: (name: string) => string;
  noPhoto: string;
};

/** The labels, from the shared `about.roster` namespace. */
async function getRosterLabels(): Promise<RosterLabels> {
  const t = await getTranslations("about.roster");
  return {
    unsectioned: t("unsectioned"),
    count: (count) => t("count", { count }),
    role: t("roleLabel"),
    position: t("positionLabel"),
    note: t("responsibilityLabel"),
    education: t("educationLabel"),
    viewProfile: t("viewProfile"),
    viewProfileOf: (name) => t("viewProfileOf", { name }),
    noPhoto: t("noPhoto"),
  };
}

export default async function PeopleRoster({
  groups,
  locale,
}: {
  groups: RosterGroup[];
  locale: AboutLocale;
}) {
  return <PeopleRosterView groups={groups} locale={locale} labels={await getRosterLabels()} />;
}

/** The synchronous half — exported so it can be rendered in a unit test
 *  without a next-intl request context. */
export function PeopleRosterView({
  groups,
  locale,
  labels,
}: {
  groups: RosterGroup[];
  locale: AboutLocale;
  labels: RosterLabels;
}) {
  return (
    /* An ORDERED list: the order of the panels is the hierarchy. */
    <ol className="roster-panels">
      {groups.map((group, index) => {
        const heading = rosterGroupHeading(group, locale);
        const description = rosterGroupDescription(group, locale);
        const anchor = rosterGroupAnchor(group.key);
        const headingId = `${anchor}-heading`;
        const leadership = group.layout === "leadership";
        const BandIcon = leadership ? Landmark : Users;

        return (
          <li key={group.key}>
            {/* The panel carries the anchor so another page can link straight
                to a group (`/about/team#group-<key>`); scroll-mt clears the
                sticky header and sub-navigation. */}
            <section
              id={anchor}
              aria-labelledby={headingId}
              className={`roster-panel scroll-mt-28 ${leadership ? "roster-panel--leadership" : ""}`}
            >
              {/* The band: the group's name on solid navy, white text. Literal
                  navy on purpose — it stays navy in both themes, like the hero
                  and the footer it echoes. The count sits at the far end as a
                  quiet figure outside the heading, so a screen reader hears
                  the group's name and not "Lecturers 5 members". */}
              <header className="roster-band">
                <BandIcon className="h-5 w-5 shrink-0" aria-hidden="true" />
                <h3 id={headingId} lang={heading?.lang} className="roster-band__title about-wrap">
                  {heading?.text ?? labels.unsectioned}
                </h3>
                <span className="roster-band__count">{labels.count(group.people.length)}</span>
              </header>

              <div className="roster-panel__body">
                {description && (
                  <p
                    lang={description.lang}
                    className="about-copy about-measure mb-4 text-sm text-text-body"
                  >
                    {description.text}
                  </p>
                )}
                <ul
                  className={
                    leadership ? "roster-grid roster-grid--centered" : "roster-grid roster-grid--five"
                  }
                >
                  {group.people.map((person, personIndex) => (
                    <li key={person.id} className={leadership ? "roster-grid__lead" : ""}>
                      <PersonCard
                        person={person}
                        locale={locale}
                        labels={labels}
                        leadership={leadership}
                        /* The first portrait above the fold is the page's
                           LCP candidate; the rest stay lazy. */
                        priority={index === 0 && personIndex === 0}
                      />
                    </li>
                  ))}
                </ul>
              </div>
            </section>
          </li>
        );
      })}
    </ol>
  );
}

/**
 * One person: portrait, name in both scripts, headline, detail line, and the
 * profile link. The link is stretched over the card — it is the only
 * interactive element on it — and its accessible name carries the person and
 * CONTAINS the visible label, so a screen-reader link list is not a column of
 * identical "View staff profile" entries and a voice-control user can say
 * what they see.
 */
function PersonCard({
  person,
  locale,
  labels,
  leadership,
  priority,
}: {
  person: RosterPerson;
  locale: AboutLocale;
  labels: RosterLabels;
  leadership: boolean;
  priority: boolean;
}) {
  const name = rosterName(person, locale);
  const headline = rosterHeadline(person, locale);
  const note = leadership ? rosterNote(person, locale) : null;
  const href = rosterProfilePath(person);
  const displayName = name?.primary.text ?? (person.name_en || person.name_km);
  // Never `name.charAt(0)`: most names here open with an honorific, so that
  // drew "M" for each Mr/Mrs/Ms and "D" for each Dr.
  const initials = committeeInitials(person);

  return (
    <article className="roster-card">
      {/* A fixed 4:5 frame, reserved before the bytes arrive so nothing shifts
          when the photo decodes; a restrained monogram when the library has no
          portrait — never a stock silhouette, which reads as a real person the
          reader cannot identify. object-top: a portrait cropped from the
          centre cuts foreheads. */}
      <div className="roster-card__photo">
        {person.photo_url ? (
          <Image
            src={person.photo_url}
            alt={person.photo_alt ?? ""}
            fill
            priority={priority}
            sizes={
              leadership
                ? "(min-width: 640px) 15rem, 45vw"
                : "(min-width: 1024px) 13rem, (min-width: 640px) 30vw, 45vw"
            }
            className="object-cover object-top"
          />
        ) : (
          <div className="roster-monogram">
            <span aria-hidden="true" className="roster-monogram__mark">
              {initials}
            </span>
            <span className="sr-only">{labels.noPhoto}</span>
          </div>
        )}
      </div>

      {/* Bilingual names are STACKED, never joined on one line: the two
          scripts have different shapes and a single line reads as neither. */}
      <h4 className="roster-card__name about-wrap">
        {name && (
          <>
            <span lang={name.primary.lang} className="block">
              {name.primary.text}
            </span>
            {name.secondary && (
              <span lang={name.secondary.lang} className="roster-card__alt about-wrap block">
                {name.secondary.text}
              </span>
            )}
          </>
        )}
      </h4>

      {headline && (
        <p lang={headline.lang} className="roster-card__role about-wrap">
          {/* The label says WHICH claim it is — a committee role and a staff
              position are different facts. */}
          <span className="sr-only">
            {person.headline_kind === "role" ? labels.role : labels.position}:{" "}
          </span>
          <span>{headline.text}</span>
        </p>
      )}

      {person.detail && (
        <p className="roster-card__line about-wrap">
          <span className="sr-only">{labels.education}: </span>
          {person.detail}
        </p>
      )}

      {note && (
        <p lang={note.lang} className="roster-card__line about-copy about-wrap">
          <span className="sr-only">{labels.note}: </span>
          {note.text}
        </p>
      )}

      {href && (
        <Link
          href={href}
          aria-label={labels.viewProfileOf(displayName)}
          className="roster-card__link roster-card__link--stretch"
        >
          {labels.viewProfile}
          <ArrowRight className="h-3.5 w-3.5" aria-hidden="true" />
        </Link>
      )}
    </article>
  );
}
