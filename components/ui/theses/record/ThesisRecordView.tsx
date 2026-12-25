import type { ReactNode } from "react";
import Image from "next/image";
import { ArrowLeft } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";
import BreadcrumbNav from "@/components/ui/core/BreadcrumbNav";
import ThesisViewPing from "@/components/ui/theses/ThesisViewPing";
import type { RelatedThesis, ThesisRecord } from "@/lib/theses/record";
import ThesisTitleBlock from "./ThesisTitleBlock";
import AccessPanel from "./AccessPanel";
import SectionNav, { type SectionNavItem } from "@/components/ui/record/SectionNav";
import AbstractBlock from "./AbstractBlock";
import ContentsList from "./ContentsList";
import FullTextPreview from "./FullTextPreview";
import ReferenceList from "./ReferenceList";
import DetailsTable from "./DetailsTable";
import CitePanel from "@/components/ui/record/CitePanel";
import RelatedTheses from "./RelatedTheses";
import ActionDock from "./ActionDock";
import ThesisEditLink from "./ThesisEditLink";
import { SECTION, SECTION_HEADING_LATIN_FIRST } from "@/components/ui/record/styles";

/**
 * The thesis record page, composed from its record (lib/theses/record.ts).
 *
 * Nothing here resolves a label or decides a fact: the record already says
 * which facts exist, which sections have content and what an anonymous reader
 * may do. The viewer's own state arrives in the browser (useThesisAccess), so
 * this markup is the same for every visitor.
 *
 * One background, hairlines between sections, one primary action, one
 * Details table — the book record page's system. One grid, two arrangements:
 *
 *   phone   Overview → reading action → sticky section tabs → sections
 *   lg      a sticky 260px rail (cover, reading action, Save · Share · Cite,
 *           On this page) beside the Overview and the sections
 *
 * The rail is ONE element in both: below `lg` its cover and rail index are
 * hidden and it sits, by `order`, between the Overview and the sections, so
 * the reading action is mounted exactly once — the phone dock watches its id.
 */
export default function ThesisRecordView({
  record,
  related,
  locale,
  reportEmail,
  seo,
  metricsLink,
  connections,
}: {
  record: ThesisRecord;
  related: RelatedThesis[];
  locale: "en" | "km";
  reportEmail?: string | null;
  /** JSON-LD, rendered first inside the article. */
  seo?: ReactNode;
  /** The way to the public figures, under the Overview. */
  metricsLink?: ReactNode;
  /** Subject and author hubs, after the related theses. */
  connections?: ReactNode;
}) {
  const t = useTranslations("thesisDetail");
  const tNav = useTranslations("nav");
  const tCite = useTranslations("cite");
  const has = (id: string) => record.sections.some((s) => s.id === id);
  const count = (id: string) => record.sections.find((s) => s.id === id)?.count;

  // The sections this record has, in page order. The full text is not listed:
  // it exists only for a reader who can open the file, which the cached
  // markup cannot know.
  const sections: SectionNavItem[] = [
    ...(has("abstract") ? [{ id: "abstract", label: t("sectionAbstract") }] : []),
    ...(has("contents") ? [{ id: "contents", label: t("sectionContents"), count: count("contents") }] : []),
    ...(has("references") ? [{ id: "references", label: t("sectionReferences"), count: count("references") }] : []),
    { id: "details", label: t("details") },
    { id: "cite", label: tCite("citeThesis"), short: tCite("cite") },
    ...(related.length > 0 ? [{ id: "related", label: t("relatedTitle"), short: t("relatedShort") }] : []),
  ];

  // On a phone the tabs' own line opens the first section.
  const first = sections[0].id;
  const sectionClass = (id: string) => (id === first ? `${SECTION} max-lg:mt-0 max-lg:border-t-0` : SECTION);

  return (
    // One <article> holding one <h1>. `scroll-smooth` is set here rather than
    // globally so the section anchors glide; it defers to reduced motion.
    <article className="thesis-page scroll-smooth bg-bg-body pb-28 lg:pb-24">
      {seo}
      <ThesisViewPing id={record.id} />

      <div className="page-container">
        <div className="flex min-h-11 items-center gap-3 pt-3 lg:pt-6">
          {/* A phone gets one step back; a laptop gets the trail. */}
          <Link
            href="/theses"
            className="focus-field inline-flex min-h-11 items-center gap-1.5 rounded-sm text-[14px] font-medium text-text-muted hover:text-brand lg:hidden"
          >
            <ArrowLeft className="size-4" aria-hidden="true" />
            {tNav("theses")}
          </Link>
          <BreadcrumbNav className="hidden min-w-0 flex-wrap items-center gap-x-2 gap-y-1 text-[14px] text-text-muted lg:flex">
            <Link href="/" className="focus-field rounded-sm hover:text-brand hover:underline">
              {tNav("home")}
            </Link>
            <span aria-hidden="true" className="text-border-strong">/</span>
            <Link href="/theses" className="focus-field rounded-sm hover:text-brand hover:underline">
              {tNav("theses")}
            </Link>
            <span aria-hidden="true" className="text-border-strong">/</span>
            <span className="text-text-body">
              {record.typeLabel}
            </span>
          </BreadcrumbNav>
          <ThesisEditLink id={record.id} recordAccess={record.access} />
        </div>

        <div className="mt-2 flex flex-col lg:mt-8 lg:grid lg:grid-cols-[260px_minmax(0,1fr)] lg:gap-x-16">
          <div className="order-1 min-w-0 lg:col-start-2 lg:row-start-1">
            <ThesisTitleBlock record={record} />
            {metricsLink}
          </div>

          <aside className="order-2 mt-6 min-w-0 lg:sticky lg:top-6 lg:col-start-1 lg:row-span-2 lg:row-start-1 lg:mt-0 lg:max-h-[calc(100dvh-3rem)] lg:self-start lg:overflow-y-auto lg:overscroll-contain lg:[scrollbar-width:thin]">
            <div className="hidden lg:mb-5 lg:block">
              <Cover record={record} />
            </div>
            <AccessPanel
              id={record.id}
              title={record.title.text}
              recordAccess={record.access}
              path={record.path}
              permalink={record.permalink}
              signInHref={record.signInHref}
              contactHref={record.contactHref}
            />
            <div className="mt-4 hidden lg:block">
              <SectionNav variant="rail" items={[{ id: "overview", label: t("overview") }, ...sections]} />
            </div>
          </aside>

          <div className="order-3 min-w-0 lg:col-start-2 lg:row-start-2">
            <SectionNav variant="tabs" items={sections} />

            {has("abstract") && (
              <section id="abstract" aria-labelledby="abstract-heading" className={sectionClass("abstract")}>
                <AbstractBlock
                  abstract={record.abstract}
                  abstractKm={record.abstractKm}
                  keywords={record.keywords}
                  locale={locale}
                />
              </section>
            )}
            {has("contents") && (
              <section id="contents" aria-labelledby="contents-heading" className={sectionClass("contents")}>
                <ContentsList entries={record.contents} />
              </section>
            )}
            {has("full-text") && (
              <FullTextPreview
                reportId={record.id}
                title={record.title.text}
                recordAccess={record.access}
                reportEmail={reportEmail}
              />
            )}
            {has("references") && (
              <section id="references" aria-labelledby="references-heading" className={sectionClass("references")}>
                <h2 id="references-heading" className={SECTION_HEADING_LATIN_FIRST}>
                  {t("sectionReferences")}
                </h2>
                <ReferenceList references={record.references} />
              </section>
            )}

            <DetailsTable record={record} />
            <CitePanel
              citations={record.citations}
              heading={tCite("citeThesis")}
              headingClassName={SECTION_HEADING_LATIN_FIRST}
              fullWidth
            />
            <RelatedTheses items={related} />
            {connections}
          </div>
        </div>
      </div>

      <ActionDock id={record.id} recordAccess={record.access} signInHref={record.signInHref} />
    </article>
  );
}

/**
 * The cover: 3:4, a 6px radius and a hairline, no shadow.
 * Most theses have none; then a quiet plate with the college's seal and the
 * type, so the rail keeps its shape without pretending to be a cover.
 */
function Cover({ record }: { record: ThesisRecord }) {
  return (
    <div className="relative aspect-[3/4] w-full overflow-hidden rounded-md border border-divider bg-bg-surface">
      {record.coverUrl ? (
        <Image src={record.coverUrl} alt="" fill sizes="260px" className="object-cover" />
      ) : (
        <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center">
          <Image src="/logo.png" alt="" width={64} height={64} className="size-16 opacity-80" />
          <span className="text-[14px] font-medium text-text-muted">{record.typeLabel}</span>
        </div>
      )}
    </div>
  );
}
