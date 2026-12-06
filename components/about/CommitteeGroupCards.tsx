// components/about/CommitteeGroupCards.tsx
//
// §3 of /about/committee: one card per committee group on a muted band — a
// round icon tile, the group's name, its description where the library wrote
// one, how many people it holds, and a button to the people themselves.
//
// The glyph comes from groupCardIcons() — by layout and position, never by the
// group's name — and the button goes to the team roster (TEAM_ROSTER_HREF):
// committee groups and team sections are separate tables with nothing joining
// them, so there is no single team panel a committee group could point at.
//
// A server component; the only interactive element on a card is its button.

import { ArrowRight, BookOpen, GraduationCap, Landmark, Users, type LucideIcon } from "lucide-react";

import { Link } from "@/i18n/navigation";
import type { AboutLocale } from "@/lib/about/format";
import {
  rosterGroupDescription,
  rosterGroupHeading,
  type RosterGroup,
} from "@/lib/about/roster";
import { groupCardIcons, TEAM_ROSTER_HREF, type GroupIcon } from "@/lib/committee/presentation";

const ICONS: Record<GroupIcon, LucideIcon> = {
  landmark: Landmark,
  graduation: GraduationCap,
  book: BookOpen,
  users: Users,
};

export type GroupCardsCopy = {
  heading: string;
  unsectioned: string;
  count: (count: number) => string;
  viewMembers: string;
  viewMembersOf: (group: string) => string;
};

export default function CommitteeGroupCards({
  groups,
  locale,
  copy,
}: {
  groups: RosterGroup[];
  locale: AboutLocale;
  copy: GroupCardsCopy;
}) {
  const icons = groupCardIcons(groups);

  return (
    <section id="groups" aria-labelledby="groups-heading" className="committee-groups scroll-mt-24">
      <h2
        id="groups-heading"
        className="about-wrap text-center text-2xl font-semibold tracking-tight text-text-heading sm:text-3xl"
      >
        {copy.heading}
      </h2>
      <ul className="mt-8 grid gap-5 md:grid-cols-2 lg:grid-cols-3">
        {groups.map((group, index) => {
          const heading = rosterGroupHeading(group, locale);
          const description = rosterGroupDescription(group, locale);
          const title = heading?.text ?? copy.unsectioned;
          const Icon = ICONS[icons[index]];
          return (
            <li key={group.key} className="flex">
              <article className="committee-group-card">
                <span aria-hidden="true" className="committee-group-card__icon">
                  <Icon className="h-7 w-7" />
                </span>
                <h3 lang={heading?.lang} className="about-wrap mt-6 text-lg font-bold text-text-heading">
                  {title}
                </h3>
                {description && (
                  <p lang={description.lang} className="about-copy about-wrap mt-2 text-sm text-text-body">
                    {description.text}
                  </p>
                )}
                <p className="committee-group-card__count">{copy.count(group.people.length)}</p>
                <Link
                  href={TEAM_ROSTER_HREF}
                  aria-label={copy.viewMembersOf(title)}
                  className="committee-group-card__button"
                >
                  {copy.viewMembers}
                  <ArrowRight className="h-4 w-4" aria-hidden="true" />
                </Link>
              </article>
            </li>
          );
        })}
      </ul>
    </section>
  );
}
