// components/ui/home/FaqSection.tsx
//
// Section 10 of the homepage: "Frequently asked questions". Six questions the
// front desk actually gets, phrased the way readers ask them.
//
// Left: the heading and how to reach a person — the library's phone and
// Telegram from System Settings, and the opening hours as the settings derive
// them (never typed here). It stays in view on a wide screen while the
// questions scroll past it.
//
// Right: native <details>, so every answer is in the HTML, opens without
// JavaScript and is found by the browser's find-in-page. Gold 01–06, and a
// round + that turns into a navy × when open. Where ::details-content is
// supported the answer slides open (home-motion.css, `.hm-faq`); elsewhere,
// and under reduced motion, it simply appears.
//
// The FAQPage node is built from the same faqItems() list, so the schema
// cannot disagree with the visible text (a Google structured-data rule).

import NextLink from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ArrowRight, ArrowUpRight, Phone, Plus, Send } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { GOLD } from "@/components/about/primitives";
import { isLocaleScoped } from "@/lib/routing/locale-scope";
import { ordinal } from "@/lib/home/layout";
import { ROW, ROW_LINK, RowLabel } from "./explore-kit";
import { HomeSection, SectionHead, keyWord } from "./kit";

type FaqItem = {
  q: string;
  a: string;
  /** Optional deep link shown after the answer. */
  href?: string;
};

type HomeTranslate = Awaited<ReturnType<typeof getTranslations<"home">>>;

/** The six questions, from the translation strings — the one list both the
 *  visible rows and the FAQPage node read, so they cannot disagree. */
function faqItems(t: HomeTranslate): FaqItem[] {
  return [
    { q: t("faqQ1"), a: t("faqA1"), href: "/policy" },
    { q: t("faqQ2"), a: t("faqA2"), href: "/offline-books" },
    { q: t("faqQ3"), a: t("faqA3"), href: "/auth/signup" },
    { q: t("faqQ4"), a: t("faqA4"), href: "/catalogs" },
    { q: t("faqQ5"), a: t("faqA5") },
    { q: t("faqQ6"), a: t("faqA6"), href: "/contact" },
  ];
}

/**
 * The homepage's FAQPage node (kept, D10 — none is added elsewhere). The
 * homepage puts it in its ONE JSON-LD block (SEO Phase 4) rather than this
 * section rendering a block of its own.
 */
export async function homeFaqNode(locale: string) {
  const t = await getTranslations({ locale, namespace: "home" });
  return {
    "@type": "FAQPage",
    mainEntity: faqItems(t).map((item) => ({
      "@type": "Question",
      name: item.q,
      acceptedAnswer: { "@type": "Answer", text: item.a },
    })),
  };
}

/** "Learn more →" under an answer. /auth is OUTSIDE the locale scheme, and the
 *  localized Link would send a Khmer reader to /km/auth/signup, which 404s —
 *  isLocaleScoped() is the shared rule (lib/routing/locale-scope.test.ts). */
function LearnMore({ href, children }: { href: string; children: string }) {
  const Anchor = isLocaleScoped(href) ? Link : NextLink;
  return (
    <Anchor
      href={href}
      className="mt-3 inline-flex min-h-11 items-center gap-1.5 rounded text-[14px] font-semibold text-brand hover:underline hover:underline-offset-4"
    >
      {children}
      <ArrowRight className="size-4" aria-hidden />
    </Anchor>
  );
}

export default async function FaqSection({
  phone,
  phoneTel,
  telegram,
  hours,
}: {
  /** The library's phone as it is written, and its tel: URL. */
  phone: string;
  phoneTel: string;
  telegram: string;
  /** The opening hours as a sentence, derived by System Settings. */
  hours: string;
}) {
  const [t, tPage, locale] = await Promise.all([
    getTranslations("home"),
    getTranslations("homePage"),
    getLocale(),
  ]);
  const items = faqItems(t);

  return (
    <HomeSection id="faq" headingId="faq-title">
      <div className="grid gap-10 lg:grid-cols-[minmax(0,5fr)_minmax(0,7fr)] lg:gap-16">
        {/* ── The heading, and a person to ask ── */}
        <div className="min-w-0 lg:sticky lg:top-28 lg:self-start">
          <SectionHead
            headingId="faq-title"
            eyebrow={t("faqEyebrow")}
            title={tPage.rich("faqTitleRich", { k: keyWord })}
            intro={tPage("faqIntro")}
            className="lg:mb-8"
          />
          {(phoneTel || telegram) && (
            <div className="reveal">
              <h3 className="about-title font-record text-[22px] font-semibold leading-[1.25] text-brand lg:text-[24px]">
                {tPage("faqAskLibrarian")}
              </h3>
              <ul className="mt-3 border-b border-divider">
                {phoneTel && (
                  <li className={ROW}>
                    <a href={phoneTel} className={`${ROW_LINK} flex min-w-0 items-center gap-3`}>
                      <Phone className="size-4 shrink-0 text-brand" aria-hidden />
                      <RowLabel label={tPage("faqCall")} />
                    </a>
                    <span className={`${GOLD} shrink-0 font-record text-[19px] font-semibold tabular-nums`}>{phone}</span>
                  </li>
                )}
                {telegram && (
                  <li className={ROW}>
                    <a
                      href={telegram}
                      target="_blank"
                      rel="noopener noreferrer"
                      className={`${ROW_LINK} flex min-w-0 items-center gap-3`}
                    >
                      <Send className="size-4 shrink-0 text-brand" aria-hidden />
                      <RowLabel label={tPage("faqTelegram")} />
                      <span className="sr-only">{tPage("exploreExternal")}</span>
                    </a>
                    <ArrowUpRight className="size-4 shrink-0 text-text-muted group-hover:text-brand" aria-hidden />
                  </li>
                )}
              </ul>
              {hours && (
                <p className="about-copy mt-4 text-[14px] leading-[1.7] text-text-muted">
                  {tPage("faqFrontDesk", { hours })}
                </p>
              )}
            </div>
          )}
        </div>

        {/* ── The questions ── */}
        <div className="hm-faq min-w-0 border-b border-divider">
          {items.map((item, i) => (
            // The first is open so the pattern explains itself.
            <details key={item.q} open={i === 0} className="border-t border-divider">
              <summary className="focus-field flex min-h-11 cursor-pointer items-center gap-4 rounded-md py-5">
                <span aria-hidden className={`${GOLD} w-8 shrink-0 font-record text-[20px] font-bold tabular-nums`}>
                  {ordinal(i + 1, locale)}
                </span>
                <span className="about-title about-wrap flex-1 text-[17px] font-semibold leading-[1.45] text-text-heading lg:text-[18px]">
                  {item.q}
                </span>
                <span
                  aria-hidden
                  className="hm-faq-icon flex size-9 shrink-0 items-center justify-center rounded-full"
                >
                  <Plus className="size-4" strokeWidth={2.2} />
                </span>
              </summary>
              <div className="pb-6 pl-12 pr-2 lg:pr-14">
                <p className="about-copy about-wrap text-[15px] leading-[1.8] text-text-body lg:text-[16px]">{item.a}</p>
                {item.href && <LearnMore href={item.href}>{t("faqLearnMore")}</LearnMore>}
              </div>
            </details>
          ))}
        </div>
      </div>
    </HomeSection>
  );
}
