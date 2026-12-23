import { notFound } from "next/navigation";
import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";

import { getJournalForAdmin } from "@/app/actions/journals";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { journalIssns } from "@/lib/journals/issn";
import { journalPath } from "@/lib/journals/urls";
import IssuesEditor from "../_components/IssuesEditor";
import JournalForm from "../_components/JournalForm";
import { TabContent } from "../_components/motion";
import { JournalPageHeader, LinkTabs, StatusDot } from "../_components/PageParts";
import { SECONDARY } from "../_components/styles";

type Tab = "details" | "issues";

/**
 * One journal, two jobs: its details (what the public page says about it) and
 * its issues and their contents. Tabs are links (`?tab=issues`) and so is each
 * issue (`&issue=<id>`), so a librarian can bookmark or be sent to any of them.
 */
export default async function EditJournalPage({
  params,
  searchParams,
}: {
  params: Promise<{ id: string }>;
  searchParams: Promise<{ tab?: string; issue?: string | string[] }>;
}) {
  await requireRouteAccess("journals.edit");
  const [{ id }, { tab: rawTab, issue }] = await Promise.all([params, searchParams]);
  const tab: Tab = rawTab === "issues" ? "issues" : "details";
  const [t, locale, detail] = await Promise.all([getTranslations("adminJournals"), getLocale(), getJournalForAdmin(id)]);
  if (!detail) notFound();
  const { journal } = detail;
  const issn = journalIssns(journal)[0]?.value;
  const publisher = locale === "km" ? (journal.publisher_name_km ?? journal.publisher_name) : journal.publisher_name;

  return (
    <div className="journal-page w-full space-y-5">
      <JournalPageHeader
        back={t("backToList")}
        title={journal.title}
        description={[publisher, issn && `ISSN ${issn}`].filter(Boolean).join(" · ")}
        actions={
          <>
            <StatusDot on={journal.is_published} label={journal.is_published ? t("published") : t("draft")} />
            {journal.is_published && (
              <a href={journalPath(journal.slug)} target="_blank" rel="noopener noreferrer" className={SECONDARY}>
                <ExternalLink className="h-4 w-4" aria-hidden="true" />
                {t("viewPage")}
                <span className="sr-only">({t("newTab")})</span>
              </a>
            )}
          </>
        }
      />

      <LinkTabs
        label={t("editJournal")}
        tabs={[
          { href: `/admin/journals/${id}`, label: t("tabDetails"), current: tab === "details" },
          { href: `/admin/journals/${id}?tab=issues`, label: t("tabIssues"), count: detail.issues.length, current: tab === "issues" },
        ]}
      />

      <TabContent name={tab}>
        {tab === "details" ? (
          <JournalForm
            key={journal.id}
            initial={journal}
            shareNational={detail.shareNational}
            publishedArticleCount={detail.publishedArticleCount}
          />
        ) : (
          <IssuesEditor
            journal={journal}
            volumes={detail.volumes}
            issues={detail.issues}
            issueId={Array.isArray(issue) ? issue[0] : issue}
          />
        )}
      </TabContent>
    </div>
  );
}
