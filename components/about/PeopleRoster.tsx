// components/about/PeopleRoster.tsx
//
// The Library Team roster on /about/team: ONE page section per group, in the
// library's order, each a real <section> named by its <h2> and carrying the
// stable `#group-<key>` anchor other pages link to. Sections render as
// siblings, so the About shell's hairline rhythm applies to them like to any
// other section, and each lands in "On this page".
//
// Two compositions, keyed on `group.layout` — never on the text of a role,
// because a rule that recognised "Head" would recognise nothing on /km:
//   • leadership — people side by side: a 150px portrait beside the role
//     label (both languages), the name in serif navy, the other-script name,
//     the qualification and the leadership note.
//   • grid — three columns on desktop, two on a phone: a 4:5 portrait, the
//     role in gold, the name, the other-script name, one qualification line.
//
// A SERVER component with no interactive island: the page is a roster, so
// there is nothing to hydrate.
//
// It draws the neutral shape in lib/about/roster.ts, never a page's own rows;
// lib/team/roster.ts decides what a staff row means on a card.
//
// Every field is optional except the name, and each is simply absent when the
// library has not supplied it: no "N/A", no stranger's placeholder portrait,
// no invented qualification. A missing portrait is the person's initials in
// navy on the soft brand surface.

import Image from "next/image";
import { getTranslations } from "next-intl/server";
import { ArrowRight } from "lucide-react";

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
// The honorific-aware monogram rule ("Mr. Dara Sok" → "DS", never "M").
import { committeeInitials } from "@/lib/committee/public";
import { AboutSection, GOLD } from "./primitives";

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

/** The "On this page" entries for the roster's sections — one definition, so
 *  a rail link and the section it points at cannot disagree. */
export function rosterSections(groups: RosterGroup[], locale: AboutLocale, unsectioned: string) {
  return groups.map((group) => ({
    id: rosterGroupAnchor(group.key),
    label: rosterGroupHeading(group, locale)?.text ?? unsectioned,
  }));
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
    <>
      {groups.map((group, index) => {
        const heading = rosterGroupHeading(group, locale);
        const description = rosterGroupDescription(group, locale);
        const leadership = group.layout === "leadership";
        return (
          <AboutSection
            key={group.key}
            id={rosterGroupAnchor(group.key)}
            title={<span lang={heading?.lang}>{heading?.text ?? labels.unsectioned}</span>}
            description={
              description ? <span lang={description.lang}>{description.text}</span> : undefined
            }
            // The count sits outside the heading, so a screen reader hears
            // the group's name and not "Lecturers 5 members".
            action={<span className="text-[13px] text-text-muted">{labels.count(group.people.length)}</span>}
            data-roster-layout={group.layout}
          >
            <ul
              className={
                leadership
                  ? "grid gap-x-10 gap-y-8 md:grid-cols-2"
                  : "grid grid-cols-2 gap-x-5 gap-y-8 sm:gap-x-8 lg:grid-cols-3"
              }
            >
              {group.people.map((person, personIndex) => (
                <li key={person.id}>
                  {leadership ? (
                    <LeaderProfile
                      person={person}
                      locale={locale}
                      labels={labels}
                      // The first portrait is the page's LCP candidate.
                      priority={index === 0 && personIndex === 0}
                    />
                  ) : (
                    <PersonCard person={person} locale={locale} labels={labels} />
                  )}
                </li>
              ))}
            </ul>
          </AboutSection>
        );
      })}
    </>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Parts
   ──────────────────────────────────────────────────────────────────────────── */

/** The portrait, or the person's initials when the library has none. The
 *  frame is reserved before the bytes arrive, so nothing shifts on decode;
 *  object-top, because a portrait cropped from the centre cuts foreheads. */
function Portrait({
  person,
  labels,
  sizes,
  priority = false,
  className,
  markClassName,
}: {
  person: RosterPerson;
  labels: RosterLabels;
  sizes: string;
  priority?: boolean;
  className: string;
  markClassName: string;
}) {
  return (
    <div className={`relative overflow-hidden rounded-[10px] bg-surface-brand-soft ${className}`}>
      {person.photo_url ? (
        <Image
          src={person.photo_url}
          alt={person.photo_alt ?? ""}
          fill
          priority={priority}
          sizes={sizes}
          className="object-cover object-top"
        />
      ) : (
        <div className="flex size-full items-center justify-center">
          <span aria-hidden="true" data-roster-initials className={`font-record font-semibold text-brand ${markClassName}`}>
            {committeeInitials(person)}
          </span>
          <span className="sr-only">{labels.noPhoto}</span>
        </div>
      )}
    </div>
  );
}

/** The role line — screen readers are told WHICH claim it is, because a
 *  committee role and a staff position are different facts. */
function RoleLine({
  person,
  locale,
  labels,
  withOtherLanguage,
  className,
}: {
  person: RosterPerson;
  locale: AboutLocale;
  labels: RosterLabels;
  withOtherLanguage: boolean;
  className: string;
}) {
  const headline = rosterHeadline(person, locale);
  if (!headline) return null;
  const other = withOtherLanguage
    ? rosterHeadline(person, headline.lang === "km" ? "en" : "km")
    : null;
  const showOther = other && other.lang !== headline.lang && other.text !== headline.text;
  return (
    <p className={`about-wrap text-[13px] font-semibold leading-[1.6] ${GOLD} ${className}`}>
      <span className="sr-only">
        {person.headline_kind === "role" ? labels.role : labels.position}:{" "}
      </span>
      <span lang={headline.lang}>{headline.text}</span>
      {showOther && (
        <>
          <span aria-hidden="true"> · </span>
          <span lang={other.lang}>{other.text}</span>
        </>
      )}
    </p>
  );
}

/** The name in the reader's script with the other script under it — STACKED,
 *  never joined on one line. */
function NameBlock({
  person,
  locale,
  className,
}: {
  person: RosterPerson;
  locale: AboutLocale;
  className: string;
}) {
  const name = rosterName(person, locale);
  if (!name) return null;
  return (
    <>
      <h3 lang={name.primary.lang} className={`about-title about-wrap text-brand ${className}`}>
        {name.primary.text}
      </h3>
      {name.secondary && (
        <p lang={name.secondary.lang} className="about-wrap mt-0.5 text-[14px] text-text-body">
          {name.secondary.text}
        </p>
      )}
    </>
  );
}

/** The profile link. Its accessible name carries the person and CONTAINS the
 *  visible label, so a link list is not a column of identical entries and a
 *  voice-control user can say what they see. */
function ProfileLink({ person, locale, labels }: { person: RosterPerson; locale: AboutLocale; labels: RosterLabels }) {
  const href = rosterProfilePath(person);
  if (!href) return null;
  const name = rosterName(person, locale);
  const displayName = name?.primary.text ?? (person.name_en || person.name_km);
  return (
    <Link
      href={href}
      aria-label={labels.viewProfileOf(displayName)}
      className="mt-2 inline-flex min-h-11 items-center gap-1.5 rounded text-[14px] font-semibold text-brand hover:underline lg:min-h-9"
    >
      {labels.viewProfile}
      <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
    </Link>
  );
}

function LeaderProfile({
  person,
  locale,
  labels,
  priority,
}: {
  person: RosterPerson;
  locale: AboutLocale;
  labels: RosterLabels;
  priority: boolean;
}) {
  const note = rosterNote(person, locale);
  return (
    <article className="flex gap-5">
      <Portrait
        person={person}
        labels={labels}
        sizes="(min-width: 640px) 150px, 112px"
        priority={priority}
        className="aspect-[4/5] w-28 shrink-0 sm:w-[150px]"
        markClassName="text-[28px] sm:text-[34px]"
      />
      <div className="min-w-0">
        <RoleLine person={person} locale={locale} labels={labels} withOtherLanguage className="" />
        <NameBlock person={person} locale={locale} className="mt-1 font-record text-[21px] font-semibold leading-[1.3] lg:text-[22px]" />
        {person.detail && (
          <p className="about-copy mt-1.5 text-[14px] text-text-muted">
            <span className="sr-only">{labels.education}: </span>
            {person.detail}
          </p>
        )}
        {note && (
          <p lang={note.lang} className="about-copy mt-1.5 text-[14px] text-text-body">
            <span className="sr-only">{labels.note}: </span>
            {note.text}
          </p>
        )}
        <ProfileLink person={person} locale={locale} labels={labels} />
      </div>
    </article>
  );
}

function PersonCard({
  person,
  locale,
  labels,
}: {
  person: RosterPerson;
  locale: AboutLocale;
  labels: RosterLabels;
}) {
  return (
    <article className="flex h-full flex-col">
      <Portrait
        person={person}
        labels={labels}
        sizes="(min-width: 1024px) 240px, (min-width: 640px) 45vw, calc(50vw - 30px)"
        className="aspect-[4/5] w-full"
        markClassName="text-[32px] lg:text-[40px]"
      />
      <RoleLine person={person} locale={locale} labels={labels} withOtherLanguage={false} className="mt-3" />
      <NameBlock person={person} locale={locale} className="mt-0.5 text-[16px] font-semibold leading-[1.45] lg:text-[17px]" />
      {person.detail && (
        <p className="about-wrap mt-1 line-clamp-2 text-[13px] leading-[1.6] text-text-muted">
          <span className="sr-only">{labels.education}: </span>
          {person.detail}
        </p>
      )}
      <ProfileLink person={person} locale={locale} labels={labels} />
    </article>
  );
}
