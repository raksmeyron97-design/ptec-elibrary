// The frame a journal, its issue list and an issue share with the article
// page: one background, the site's container, a 260px left column and a right
// column that reaches the container's edge. On a phone the left column's
// button sits under the title, then the page's own content.
import type { ReactNode } from "react";
import { getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { BUTTON_PRIMARY } from "@/components/ui/record/styles";
import JournalBreadcrumb, { type JournalCrumb } from "@/components/ui/journals/JournalBreadcrumb";

export const JOURNAL_LINK = "focus-field rounded-sm text-brand underline-offset-[3px] hover:underline";
/** A title in a list: its underline draws itself (journal-motion.css). */
export const LIST_TITLE_LINK = "jr-title focus-field rounded-sm text-brand";
export const JOURNAL_H1 =
  "break-words font-record text-[28px] font-bold leading-[1.18] text-brand lg:text-[40px] [&:lang(km)]:leading-[1.6]";

export default function JournalLayout({
  crumbs,
  labelledBy,
  head,
  aside,
  children,
}: {
  crumbs: JournalCrumb[];
  /** The id of the page's <h1>. */
  labelledBy: string;
  head: ReactNode;
  aside: ReactNode;
  children: ReactNode;
}) {
  return (
    <div className="journal-page bg-bg-body pb-28 lg:pb-24">
      <div className="page-container">
        <JournalBreadcrumb crumbs={crumbs} />
        <article
          aria-labelledby={labelledBy}
          className="mt-2 flex flex-col lg:mt-8 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-x-16"
        >
          <div className="order-1 min-w-0 lg:col-start-2 lg:row-start-1">{head}</div>
          <aside className="order-2 min-w-0 lg:sticky lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin]">
            {aside}
          </aside>
          <div className="order-3 min-w-0 lg:col-start-2 lg:row-start-2">{children}</div>
        </article>
      </div>
    </div>
  );
}

/** Which journal an issue belongs to, at the top of the left column. Phones read it above the title. */
export function JournalNameplate({
  label,
  name,
  lang,
  href,
  issns,
}: {
  label: string;
  name: string;
  /** The name's own language, when it is not the page's. */
  lang?: string;
  href: string;
  issns: readonly string[];
}) {
  return (
    <div className="hidden border-t-[3px] border-accent pt-3.5 lg:block">
      <p className="text-[13.5px] text-text-muted">{label}</p>
      <p lang={lang} className="mt-1 break-words font-record text-[23px] font-semibold leading-[1.2] [&:lang(km)]:leading-[1.6]">
        <Link href={href} className={JOURNAL_LINK}>{name}</Link>
      </p>
      {issns.length > 0 && (
        <ul className="mt-2 text-[14px] text-text-muted">
          {issns.map((line) => <li key={line}>{line}</li>)}
        </ul>
      )}
    </div>
  );
}

/** The page's one main button: the journal's own website. Nothing when none is recorded. */
export async function JournalWebsiteButton({
  href,
  locale,
  note = false,
}: {
  href: string | null;
  locale: string;
  /** Say that submissions belong to the publisher (the journal page). */
  note?: boolean;
}) {
  if (!href) return null;
  const t = await getTranslations({ locale, namespace: "journals" });
  return (
    <div className="mt-5 lg:mt-4">
      <a href={href} target="_blank" rel="noopener noreferrer" className={`${BUTTON_PRIMARY} w-full`}>
        <ExternalLink aria-hidden="true" />
        {t("visitWebsite")}
        <span className="sr-only"> ({t("opensNewTab")})</span>
      </a>
      {note && (
        <p className="mt-2.5 text-[13.5px] leading-[1.55] text-text-muted max-lg:text-center [&:lang(km)]:leading-[1.75]">
          {t("websiteNote")}
        </p>
      )}
    </div>
  );
}
