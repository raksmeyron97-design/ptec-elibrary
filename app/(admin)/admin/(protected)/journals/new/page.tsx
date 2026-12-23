import { getTranslations } from "next-intl/server";

import { requireRouteAccess } from "@/lib/admin/route-guard";
import NewJournal from "../_components/NewJournal";
import { JournalPageHeader } from "../_components/PageParts";

export default async function NewJournalPage({ searchParams }: { searchParams: Promise<{ title?: string | string[] }> }) {
  await requireRouteAccess("journals.create");
  // "Create this journal" on Names to match arrives with the name the articles
  // use, so creating the journal links them at once.
  const raw = (await searchParams).title;
  const articleName = (Array.isArray(raw) ? raw[0] : raw)?.trim().slice(0, 300) || undefined;
  const t = await getTranslations("adminJournals");
  return (
    <div className="journal-page w-full space-y-5">
      <JournalPageHeader back={t("backToList")} title={t("newJournal")} description={t("newSubtitle")} />
      <NewJournal articleName={articleName} />
    </div>
  );
}
