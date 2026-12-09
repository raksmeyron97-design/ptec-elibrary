// components/about/AboutPageShell.tsx
//
// The frame every About SUB-page renders inside (/about itself is a full-width
// landing page with its own layout):
//
//   desktop  breadcrumb
//            ┌ 220px aside (sticky) ┐ ┌ ≤800px content ───────────────────┐
//            │ About the library    │ │ eyebrow · H1 · other-script title │
//            │  (the six pages)     │ │ intro · actions · meta            │
//            │ ──────────────       │ │ ───── section ───── section ───── │
//            │ On this page         │ │ previous / next                   │
//            └──────────────────────┘ └───────────────────────────────────┘
//
//   phone    a white header band: "About / {page} ▾" switcher, the title
//            block, full-width actions — then a sticky section tab bar.
//
// One background, hairlines between sections, no cards, no dark hero. The
// page file supplies only its content and the list of its section ids.
//
// A SERVER component. Its only client island is <OnThisPage>, which decides
// which section is current; everything else, the page switcher included
// (a native <details>), works without JavaScript.
//
// Deliberately NOT an app/about/layout.tsx: a layout would also wrap /about,
// which is not one of these pages.

import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ArrowLeft, ArrowRight, ChevronDown } from "lucide-react";
import { Link } from "@/i18n/navigation";
import PageJsonLd from "@/components/seo/PageJsonLd";
import { breadcrumbSchema } from "@/lib/seo/schema";
import { ABOUT_NAV, aboutPager } from "@/lib/about/nav";
import type { AboutPageKey } from "@/lib/about/types";
import type { AboutLocale } from "@/lib/about/format";
import OnThisPage, { type OnThisPageItem } from "./OnThisPage";
import { ActionRow } from "./actions";
import { Eyebrow } from "./primitives";

const NO_JSON_LD: readonly unknown[] = [];

/* ────────────────────────────────────────────────────────────────────────────
   Breadcrumbs
   ──────────────────────────────────────────────────────────────────────────── */

async function AboutBreadcrumbs({ currentLabel }: { currentLabel: string }) {
  const t = await getTranslations("about");
  // min-h-6 = the 24×24 CSS-px floor of WCAG 2.2 SC 2.5.8 (Target Size,
  // Minimum); breadcrumb text alone renders ~18px tall.
  const crumb = "inline-flex min-h-6 items-center rounded transition-colors hover:text-brand";
  return (
    <nav aria-label={t("breadcrumb.label")} data-about-print="hide" className="hidden lg:block">
      <ol className="flex flex-wrap items-center gap-x-2 gap-y-1 text-[13px] text-text-muted">
        <li>
          <Link href="/" className={crumb}>
            {t("breadcrumb.home")}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li>
          <Link href="/about" className={crumb}>
            {t("breadcrumb.about")}
          </Link>
        </li>
        <li aria-hidden="true">/</li>
        <li aria-current="page" className="about-wrap text-text-heading">
          {currentLabel}
        </li>
      </ol>
    </nav>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   The About pages: desktop rail and phone switcher
   ──────────────────────────────────────────────────────────────────────────── */

async function AboutRail({ current }: { current: AboutPageKey }) {
  const [t, tNav] = await Promise.all([getTranslations("about"), getTranslations("nav")]);
  return (
    <nav aria-label={t("subnav.label")} className="flex flex-col text-[14px]">
      <p className="mb-2 text-[12px] font-semibold text-text-muted">{t("subnav.label")}</p>
      <ul className="flex flex-col">
        {ABOUT_NAV.map((item) => {
          const active = item.key === current;
          return (
            <li key={item.key}>
              <Link
                href={item.href}
                aria-current={active ? "page" : undefined}
                className={`about-wrap block py-[7px] pl-3 leading-snug transition-colors hover:text-brand ${
                  active
                    ? "font-semibold text-brand shadow-[inset_2px_0_0_var(--ptec-brand)]"
                    : "text-text-body shadow-[inset_1px_0_0_var(--ptec-divider)]"
                }`}
              >
                {tNav(item.labelKey)}
              </Link>
            </li>
          );
        })}
      </ul>
    </nav>
  );
}

/**
 * The phone's page switcher: a full-width "About / {page} ▾" control that
 * opens the list of About pages. A native <details>, so it is keyboard
 * operable, announces its expanded state, and needs no JavaScript.
 */
async function AboutPageSwitcher({
  current,
  currentLabel,
}: {
  current: AboutPageKey;
  currentLabel: string;
}) {
  const [t, tNav] = await Promise.all([getTranslations("about"), getTranslations("nav")]);
  return (
    <details data-about-print="hide" className="group relative lg:hidden">
      <summary
        className="flex min-h-11 cursor-pointer list-none items-center gap-2 rounded-lg border border-divider bg-bg-body px-3.5 text-[14px] text-text-heading [&::-webkit-details-marker]:hidden"
      >
        <span className="text-text-muted">{t("breadcrumb.about")}</span>
        <span aria-hidden="true" className="text-text-muted/60">
          /
        </span>
        <span className="about-wrap min-w-0 flex-1 truncate font-semibold">{currentLabel}</span>
        <ChevronDown
          className="size-4 shrink-0 text-text-muted transition-transform group-open:rotate-180 motion-reduce:transition-none"
          aria-hidden="true"
        />
      </summary>
      <nav aria-label={t("subnav.label")} className="mt-2 border-t border-divider">
        <ul>
          <li>
            <Link
              href="/about"
              className="flex min-h-11 items-center border-b border-divider/60 text-[15px] text-text-body"
            >
              {t("eyebrow")}
            </Link>
          </li>
          {ABOUT_NAV.map((item) => {
            const active = item.key === current;
            return (
              <li key={item.key}>
                <Link
                  href={item.href}
                  aria-current={active ? "page" : undefined}
                  className={`about-wrap flex min-h-11 items-center border-b border-divider/60 text-[15px] ${
                    active ? "font-semibold text-brand" : "text-text-body"
                  }`}
                >
                  {tNav(item.labelKey)}
                </Link>
              </li>
            );
          })}
        </ul>
      </nav>
    </details>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   Pager
   ──────────────────────────────────────────────────────────────────────────── */

async function AboutPagePagination({ current }: { current: AboutPageKey }) {
  const [t, tNav] = await Promise.all([getTranslations("about"), getTranslations("nav")]);
  const { previous, next } = aboutPager(current);
  if (!previous && !next) return null;

  const link = "group flex min-h-11 flex-col gap-1 py-1";
  return (
    <nav
      aria-label={t("pager.label")}
      data-about-print="hide"
      className="mt-14 grid grid-cols-2 gap-6 border-t border-divider pt-6 lg:mt-16"
    >
      {previous ? (
        <Link href={previous.href} rel="prev" className={link}>
          <span className="inline-flex items-center gap-1.5 text-[13px] text-text-muted">
            <ArrowLeft className="size-3.5" aria-hidden="true" />
            {t("pager.previous")}
          </span>
          <span className="about-title about-wrap font-record text-[18px] font-semibold text-brand group-hover:underline lg:text-[20px]">
            {tNav(previous.labelKey)}
          </span>
        </Link>
      ) : (
        <span aria-hidden="true" />
      )}
      {next && (
        <Link href={next.href} rel="next" className={`${link} items-end text-right`}>
          <span className="inline-flex items-center gap-1.5 text-[13px] text-text-muted">
            {t("pager.next")}
            <ArrowRight className="size-3.5" aria-hidden="true" />
          </span>
          <span className="about-title about-wrap font-record text-[18px] font-semibold text-brand group-hover:underline lg:text-[20px]">
            {tNav(next.labelKey)}
          </span>
        </Link>
      )}
    </nav>
  );
}

/* ────────────────────────────────────────────────────────────────────────────
   The shell
   ──────────────────────────────────────────────────────────────────────────── */

export type AboutHeroProps = {
  /** Short label above the title, after the gold rule. */
  category: string;
  /** The page's single <h1>, in the ACTIVE locale. Usually built with
   *  the page's `titleRich` message and the `accent` tag, so the key word
   *  is gold. */
  title: ReactNode;
  /** The same title in the other language, on its own line beneath. */
  secondaryTitle?: string | null;
  secondaryLang: AboutLocale;
  /** One short introductory paragraph. */
  intro: ReactNode;
  /** The action row: at most ONE `primary`, the rest outlined or text links. */
  action?: ReactNode;
  /** A muted line under the actions, e.g. "Last reviewed … · Policy version 1.0". */
  meta?: ReactNode;
};

export default async function AboutPageShell({
  page,
  locale,
  hero,
  sections,
  banner,
  children,
  jsonLd = NO_JSON_LD,
}: {
  page: AboutPageKey;
  locale: AboutLocale;
  hero: AboutHeroProps;
  /** The page's sections, in order — drives "On this page" and the phone's
   *  tab bar. Each id must be a rendered <AboutSection id>. */
  sections: OnThisPageItem[];
  /** A one-line strip between the title block and the content, between
   *  hairlines — /about/timings' live open/closed status. */
  banner?: ReactNode;
  children: ReactNode;
  /** The page's own JSON-LD nodes. The shell renders the page's ONE block
   *  (SEO Phase 4): the site graph, this breadcrumb, and these. */
  jsonLd?: readonly unknown[];
}) {
  const [t, tNav] = await Promise.all([getTranslations("about"), getTranslations("nav")]);
  const navItem = ABOUT_NAV.find((i) => i.key === page);
  const currentLabel = navItem ? tNav(navItem.labelKey) : String(hero.category);

  return (
    <div className="about-page min-h-screen bg-bg-body">
      {/* The breadcrumb structured data mirrors the visible trail exactly. */}
      <PageJsonLd
        nodes={[
          breadcrumbSchema(
            [
              { name: t("breadcrumb.home"), path: "/" },
              { name: t("breadcrumb.about"), path: "/about" },
              { name: currentLabel },
            ],
            { locale },
          ),
          ...jsonLd,
        ]}
      />

      <div className="page-container pb-16 lg:pb-24 lg:pt-6">
        {/* The rail and the content (220 + 72 + 800px) are narrower than the
            page, so from lg they are centred as one block, the breadcrumb
            with them: it lines up with the rail, not with the page edge. */}
        <div className="lg:mx-auto lg:max-w-[1092px]">
          <AboutBreadcrumbs currentLabel={currentLabel} />

          <div className="lg:mt-10 lg:grid lg:grid-cols-[220px_minmax(0,800px)] lg:items-start lg:justify-center lg:gap-[72px]">
            <aside
              data-about-print="hide"
              className="hidden lg:sticky lg:top-6 lg:flex lg:flex-col lg:gap-7 lg:self-start"
            >
              <AboutRail current={page} />
              <OnThisPage
                variant="rail"
                items={sections}
                label={t("onThisPage")}
                heading={t("onThisPage")}
              />
            </aside>

            <div className="min-w-0">
              {/* The title block. On a phone it sits on a white band that runs
                  edge to edge, with the page switcher above it. */}
              <header className="-mx-[var(--page-gutter)] bg-bg-surface px-[var(--page-gutter)] pb-6 pt-4 lg:mx-0 lg:bg-transparent lg:px-0 lg:pb-10 lg:pt-0">
                <AboutPageSwitcher current={page} currentLabel={currentLabel} />
                <Eyebrow className="mt-6 lg:mt-0">{hero.category}</Eyebrow>
                <h1
                  lang={locale}
                  className="about-title about-wrap mt-2.5 font-record text-[38px] font-bold leading-[1.15] tracking-[-0.01em] text-brand lg:mt-3.5 lg:text-[56px] lg:leading-[1.1]"
                >
                  {hero.title}
                </h1>
                {hero.secondaryTitle && (
                  <p
                    lang={hero.secondaryLang}
                    className="about-wrap mt-1.5 text-[18px] leading-[1.6] text-text-body [&:lang(en)]:font-record [&:lang(km)]:font-kh [&:lang(km)]:leading-[1.7] lg:mt-2 lg:text-[22px]"
                  >
                    {hero.secondaryTitle}
                  </p>
                )}
                <p className="about-copy about-measure mt-3 text-[15px] text-text-body lg:mt-4 lg:text-[18px]">
                  {hero.intro}
                </p>
                {hero.action && <ActionRow className="mt-5 lg:mt-6">{hero.action}</ActionRow>}
                {hero.meta && <div className="mt-4 text-[13px] text-text-muted">{hero.meta}</div>}
              </header>

              {/* Sticky, so it is a direct child of the content column — a
                  wrapper would end its sticky range at the wrapper's bottom. */}
              <OnThisPage variant="tabs" items={sections} label={t("onThisPage")} />

              {banner && (
                <div className="border-b border-divider py-3.5 lg:border-b-0 lg:border-t lg:py-4">
                  {banner}
                </div>
              )}

              <div className="about-sections pt-7 lg:border-t lg:border-divider lg:pt-10">
                {children}
              </div>

              <AboutPagePagination current={page} />
            </div>
          </div>
        </div>
      </div>
    </div>
  );
}

export { AboutBreadcrumbs, AboutPagePagination };
