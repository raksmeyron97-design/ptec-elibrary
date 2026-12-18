// components/ui/home/GrowTheCollection.tsx
//
// Section 9 of the homepage: "The library grows when you add to it". Two
// doors, both landing in the SAME librarian queue (/admin/book-requests) via
// migration 0119's `kind` column:
//
//   deposit     — an author offers their own thesis   (filled: the one primary
//                 action of this view, and the ask the collection needs most)
//   acquisition — a reader asks the library to source a book   (outlined)
//
// Each door is a photograph, a kicker, a heading, one paragraph and three
// numbered steps, so a reader knows what happens after they press the button
// before they press it.
//
// It sits after every discovery section on purpose: the reader most likely to
// request a book is the one who has just looked and not found it.
//
// Server component: everything here is prerendered for everyone. Only the two
// dialogs are client islands, and they read auth from <SessionProvider> — a
// cookies() read anywhere in this tree would stop the homepage prerendering.

import Image from "next/image";
import { getLocale, getTranslations } from "next-intl/server";
import { aboutActionClass } from "@/components/about/action-classes";
import { GOLD } from "@/components/about/primitives";
import { getContributionCountCached } from "@/lib/home-data";
import { ordinal } from "@/lib/home/layout";
import type { BookRequestKind } from "@/app/actions/book-requests";
import ContributeDialog from "./ContributeDialog";
import { staticHomePhoto } from "./home-photos";
import { HomeSection, SectionHead, keyWord } from "./kit";

type Door = {
  kind: BookRequestKind;
  photoSrc: string;
  photoAlt: string;
  kicker: string;
  title: string;
  body: string;
  stepsLabel: string;
  steps: string[];
  cta: string;
  primary: boolean;
};

function DoorView({ door, locale }: { door: Door; locale: string }) {
  const id = `grow-${door.kind}`;
  return (
    <div className="reveal flex min-w-0 flex-col lg:row-span-7 lg:grid lg:grid-rows-subgrid">
      <div className="hm-zoom relative aspect-[3/2] overflow-clip rounded-2xl bg-bg-surface">
        <Image
          src={door.photoSrc}
          alt={door.photoAlt}
          fill
          sizes="(max-width: 1023px) 100vw, 680px"
          className="object-cover"
        />
      </div>
      <p className={`${GOLD} mt-6 text-[14px] font-semibold`}>{door.kicker}</p>
      <h3
        id={id}
        className="about-title about-wrap mt-2 font-record text-[24px] font-semibold leading-[1.2] text-brand lg:text-[28px]"
      >
        {door.title}
      </h3>
      <p className="about-copy about-wrap mt-3 max-w-[60ch] text-[15px] leading-[1.75] text-text-body lg:text-[16px]">
        {door.body}
      </p>
      <p id={`${id}-steps`} className="mt-6 text-[13px] font-semibold text-text-muted">
        {door.stepsLabel}
      </p>
      <ol aria-labelledby={`${id}-steps`} className="mt-2 flex-1">
        {door.steps.map((step, i) => (
          <li key={step} className="flex items-baseline gap-4 border-t border-divider py-3">
            <span aria-hidden className={`${GOLD} w-7 shrink-0 font-record text-[20px] font-bold tabular-nums`}>
              {ordinal(i + 1, locale)}
            </span>
            <span className="about-copy about-wrap text-[15px] leading-[1.6] text-text-heading">{step}</span>
          </li>
        ))}
      </ol>
      <div className="mt-6">
        <ContributeDialog
          kind={door.kind}
          arrow
          triggerClassName={`focus-field w-full sm:w-auto ${aboutActionClass(door.primary ? "primary" : "secondary")}`}
          triggerLabel={door.cta}
        />
      </div>
    </div>
  );
}

export default async function GrowTheCollection() {
  const [t, tPage, fulfilled, locale] = await Promise.all([
    getTranslations("home"),
    getTranslations("homePage"),
    getContributionCountCached(),
    getLocale(),
  ]);
  const photo = (key: "graduation-reports" | "shelves") => {
    const p = staticHomePhoto(key, tPage);
    return { photoSrc: p.src, photoAlt: p.alt };
  };

  const doors: Door[] = [
    {
      kind: "deposit",
      ...photo("graduation-reports"),
      kicker: tPage("growDepositKicker"),
      title: t("growDepositTitle"),
      body: t("growDepositBody"),
      stepsLabel: tPage("growDepositSteps"),
      steps: [tPage("growDepositStep1"), tPage("growDepositStep2"), tPage("growDepositStep3")],
      cta: t("growDepositCta"),
      primary: true,
    },
    {
      kind: "acquisition",
      ...photo("shelves"),
      kicker: tPage("growRequestKicker"),
      title: t("growRequestTitle"),
      body: t("growRequestBody"),
      stepsLabel: tPage("growRequestSteps"),
      steps: [tPage("growRequestStep1"), tPage("growRequestStep2"), tPage("growRequestStep3")],
      cta: t("growRequestCta"),
      primary: false,
    },
  ];

  return (
    <HomeSection id="contribute" headingId="grow-title">
      <SectionHead
        headingId="grow-title"
        eyebrow={t("growEyebrow")}
        title={tPage.rich("growTitleRich", { k: keyWord })}
        intro={tPage("growIntro")}
      />

      <div className="hm-stagger grid gap-14 lg:grid-cols-2 lg:gap-x-12 lg:gap-y-0">
        {doors.map((door) => (
          <DoorView key={door.kind} door={door} locale={locale} />
        ))}
      </div>

      {/* A statement, not a link: there is nowhere to go. The figure is the
          one fact this section owns; collection counts live in Explore. */}
      <p className="mt-10 border-t border-divider pt-5 text-[14px] text-text-muted">
        {fulfilled > 0 && (
          <>
            {t("growStatFulfilled", { count: fulfilled })}
            <span aria-hidden> · </span>
          </>
        )}
        {t("growStatCredit")}
      </p>
    </HomeSection>
  );
}
