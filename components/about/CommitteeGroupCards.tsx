// components/about/CommitteeGroupCards.tsx
//
// "Committee groups" on /about/committee: one numbered row per group — a gold
// 01, 02, 03, the group's name with its other-language name beneath, its
// description where the library wrote one, a short stack of the members'
// avatars with the count, and a link to the people themselves.
//
// The link goes to the team roster (TEAM_ROSTER_HREF): committee groups and
// team sections are separate tables with nothing joining them, so there is no
// single team section a committee group could point at, and matching them by
// name would break the first time either is renamed.
//
// A server component. The section is rendered by the page (an AboutSection),
// so this draws only the list.

import Image from "next/image";
import { ArrowRight } from "lucide-react";

import { Link } from "@/i18n/navigation";
import { localized, type AboutLocale } from "@/lib/about/format";
import { rosterGroupDescription, rosterGroupHeading, type RosterGroup } from "@/lib/about/roster";
import { committeeInitials } from "@/lib/committee/public";
import { TEAM_ROSTER_HREF } from "@/lib/committee/presentation";
import { GOLD, SubHeading } from "./primitives";

/** How many faces the stack shows before the count speaks for the rest. */
const STACK_MAX = 5;

export type GroupCardsCopy = {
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
  return (
    <ol className="border-t border-divider">
      {groups.map((group, index) => {
        const heading = rosterGroupHeading(group, locale);
        const other = localized(
          { km: group.heading_km ?? "", en: group.heading_en ?? "" },
          locale === "km" ? "en" : "km",
        );
        const description = rosterGroupDescription(group, locale);
        const title = heading?.text ?? copy.unsectioned;
        return (
          <li
            key={group.key}
            className="grid grid-cols-[2.5rem_minmax(0,1fr)] gap-x-4 border-b border-divider/60 py-5 sm:grid-cols-[3rem_minmax(0,1fr)]"
          >
            <span aria-hidden="true" className={`font-record text-[18px] font-semibold tabular-nums ${GOLD}`}>
              {String(index + 1).padStart(2, "0")}
            </span>
            <div className="min-w-0">
              <SubHeading lang={heading?.lang}>{title}</SubHeading>
              {other && other.lang !== heading?.lang && (
                <p lang={other.lang} className="about-wrap text-[14px] text-text-body">
                  {other.text}
                </p>
              )}
              {description && (
                <p lang={description.lang} className="about-copy mt-1.5 text-[15px] text-text-muted">
                  {description.text}
                </p>
              )}
              <div className="mt-3 flex flex-wrap items-center gap-x-5 gap-y-2">
                <span className="flex items-center gap-2.5">
                  <span aria-hidden="true" className="flex">
                    {group.people.slice(0, STACK_MAX).map((person) => (
                      <span
                        key={person.id}
                        className="relative -ml-2 block size-8 overflow-hidden rounded-full bg-surface-brand-soft ring-2 ring-bg-body first:ml-0"
                      >
                        {person.photo_url ? (
                          <Image src={person.photo_url} alt="" fill sizes="32px" className="object-cover object-top" />
                        ) : (
                          <span className="flex size-full items-center justify-center font-record text-[11px] font-semibold text-brand">
                            {committeeInitials(person)}
                          </span>
                        )}
                      </span>
                    ))}
                  </span>
                  <span className="text-[13px] text-text-muted">{copy.count(group.people.length)}</span>
                </span>
                <span data-about-print="hide">
                  <Link
                    href={TEAM_ROSTER_HREF}
                    aria-label={copy.viewMembersOf(title)}
                    className="inline-flex min-h-11 items-center gap-1.5 rounded text-[14px] font-semibold text-brand hover:underline lg:min-h-9"
                  >
                    {copy.viewMembers}
                    <ArrowRight className="size-3.5 shrink-0" aria-hidden="true" />
                  </Link>
                </span>
              </div>
            </div>
          </li>
        );
      })}
    </ol>
  );
}
