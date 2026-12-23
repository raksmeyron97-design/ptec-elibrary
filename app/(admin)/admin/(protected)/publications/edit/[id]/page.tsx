import { notFound } from "next/navigation";
import { getTranslations } from "next-intl/server";

import { journalNameOptions } from "@/app/actions/journals";
import { getPublicationForAdmin } from "@/app/actions/publications";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import PublicationForm from "../../_components/PublicationForm";

export default async function EditPublicationPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRouteAccess("publications.edit");

  const { id } = await params;
  const [{ data: publication, error }, journalOptions, t] = await Promise.all([
    getPublicationForAdmin(id),
    journalNameOptions(),
    getTranslations("adminArticles.form"),
  ]);

  if (error) {
    return (
      <p role="alert" className="py-8 text-sm text-danger-text">
        {t("loadError")}
      </p>
    );
  }
  if (!publication) notFound();

  return <PublicationForm initial={publication} journalOptions={journalOptions} />;
}
