import { getTranslations } from "next-intl/server";

import { listPublicationAuthors } from "@/app/actions/authors";
import { getPublicationAffiliations } from "@/app/actions/publications";
import { ErrorRetry } from "@/components/admin/content/ErrorRetry";
import { PageHeader, PageTabs } from "@/components/admin/kit";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import AffiliationsPanel from "./_components/AffiliationsPanel";
import AuthorsClient from "./_components/AuthorsClient";

/**
 * Authors and institutions, each under its own tab.
 *
 * Both lists are fetched here, on the server, and handed down whole: they are a
 * few hundred rows between them and the client filters in memory.
 * listPublicationAuthors() also returns the publication counts and duplicate
 * flags, which is the part that needs a server round trip.
 */
export default async function PublicationAuthorsPage({ searchParams }: { searchParams: Promise<{ view?: string | string[] }> }) {
  await requireRouteAccess("publications.authors");

  const [{ view }, t, { data: authors, error }, { data: affiliations }] = await Promise.all([
    searchParams,
    getTranslations("adminArticles"),
    listPublicationAuthors(),
    getPublicationAffiliations(),
  ]);
  const institutions = view === "institutions";
  const places = affiliations ?? [];

  const tabs = (
    <PageTabs
      label={t("title")}
      active={institutions ? "institutions" : "authors"}
      tabs={[
        { key: "articles", href: "/admin/publications", label: t("tabArticles") },
        { key: "authors", href: "/admin/publications/authors", label: t("tabAuthors"), count: error ? undefined : authors.length },
        { key: "institutions", href: "/admin/publications/authors?view=institutions", label: t("tabInstitutions"), count: places.length },
      ]}
    />
  );

  return (
    <div className="adm-page">
      {institutions ? (
        <AffiliationsPanel affiliations={places} tabs={tabs} />
      ) : error ? (
        <>
          <PageHeader title={t("title")} description={t("authorsSubtitle")} />
          {tabs}
          <ErrorRetry title={t("authors.loadFailed")} action={t("retry")} />
        </>
      ) : (
        <AuthorsClient authors={authors} tabs={tabs} />
      )}
    </div>
  );
}
