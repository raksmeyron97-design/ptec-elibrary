import { getTranslations } from "next-intl/server";

import { listPublicationAuthors } from "@/app/actions/authors";
import { getPublicationAffiliations } from "@/app/actions/publications";
import { JournalPageHeader, LinkTabs } from "../../journals/_components/PageParts";
import AuthorsClient from "./_components/AuthorsClient";
import AffiliationsPanel from "./_components/AffiliationsPanel";
import { requireRouteAccess } from "@/lib/admin/route-guard";

/**
 * Author and institution management.
 *
 * Both lists are fetched here, on the server, and handed down whole: they are a
 * few hundred rows between them, the client filters in memory, and the page is
 * dynamic anyway (every admin route is). listPublicationAuthors() also returns
 * the publication counts and duplicate flags, which is the part that needed a
 * server round trip.
 */
export default async function PublicationAuthorsPage() {
  await requireRouteAccess("publications.authors");

  const [t, { data: authors, error }, { data: affiliations }] = await Promise.all([
    getTranslations("adminArticles"),
    listPublicationAuthors(),
    getPublicationAffiliations(),
  ]);

  return (
    <div className="w-full space-y-8">
      <div className="journal-page space-y-5">
        <JournalPageHeader title={t("title")} description={t("authorsSubtitle")} />
        <LinkTabs
          label={t("title")}
          tabs={[
            { href: "/admin/publications", label: t("tabArticles"), current: false },
            { href: "/admin/publications/authors", label: t("tabAuthors"), current: true },
          ]}
        />
      </div>

      {error ? (
        <p role="alert" className="rounded-lg border border-danger/40 bg-danger/5 px-4 py-3 text-sm text-danger">
          {error}
        </p>
      ) : (
        <AuthorsClient authors={authors} />
      )}

      <AffiliationsPanel affiliations={affiliations ?? []} />
    </div>
  );
}
