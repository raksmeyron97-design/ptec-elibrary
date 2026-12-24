import { getTranslations } from "next-intl/server";
import { getThesisById } from "@/app/actions/theses";
import ThesisForm, { type ThesisInitial } from "@/components/admin/theses/form/ThesisForm";
import DownloadAccessCard from "@/components/admin/theses/DownloadAccessCard";
import OpenAccessCard from "@/components/admin/theses/OpenAccessCard";
import { THESIS_FULLTEXT_PUBLIC } from "@/lib/theses/open-access";
import ThesisVerifyPanel from "@/components/admin/theses/ThesisVerifyPanel";
import { normalizeStatus, STATUS_LABELS, STATUS_TONES } from "@/lib/admin/theses-shared";
import type { SupplementaryFile } from "@/lib/admin/thesis-file-validation";
import { createServiceClient } from "@/lib/supabase/server";
import { getThesisLocation } from "@/lib/files/locations";
import { getThesisRank } from "@/lib/theses/download-permission";
import { ExternalLink } from "lucide-react";
import { notFound } from "next/navigation";
import { StatusBadge } from "@/components/admin/kit";
import { BTN_SECONDARY } from "@/components/admin/kit/form";
import { getOrgIdentity } from "@/lib/system-settings/config";
import { evaluateQuality } from "@/lib/metadata-quality";
import { requireRouteAccess } from "@/lib/admin/route-guard";
import { sanitizeContents } from "@/lib/theses/contents";

export default async function EditThesisPage({ params }: { params: Promise<{ id: string }> }) {
  await requireRouteAccess("theses.edit");

  const resolvedParams = await params;
  const { data: report, error } = await getThesisById(resolvedParams.id);

  if (error || !report) {
    notFound();
  }

  // Download Access — current global rank + who last set the override.
  const service = createServiceClient();
  // The file addresses (0181: service-only). THROWS on a failed read, on
  // purpose: the form writes fileUrl and supplementaryFiles back on save, so
  // an empty value here would let one save erase the thesis's PDF reference.
  const location = await getThesisLocation(report.id, service);
  let rank: number | null = null;
  try {
    rank = await getThesisRank(service, report.id);
  } catch { /* non-fatal */ }
  let updatedByName: string | null = null;
  if (report.download_override_updated_by) {
    const { data: editor } = await service
      .from("profiles")
      .select("full_name")
      .eq("id", report.download_override_updated_by)
      .maybeSingle();
    updatedByName = editor?.full_name ?? null;
  }
  // Verification state for the Review step. The checklist is scored here, on
  // the saved row, because that is what the verify action stamps — see the
  // note in ThesisVerifyPanel.
  let verifierName: string | null = null;
  if (report.verified_by) {
    const { data: verifier } = await service
      .from("profiles")
      .select("full_name, email")
      .eq("id", report.verified_by as string)
      .maybeSingle();
    verifierName = verifier?.full_name || verifier?.email || null;
  }
  const quality = evaluateQuality("thesis", report);

  const currentOverride =
    report.download_override === "allow" || report.download_override === "block"
      ? report.download_override
      : "inherit";

  const initial: ThesisInitial = {
    id: report.id,
    title: report.title ?? "",
    slug: report.slug ?? "",
    doi: report.doi ?? null,
    thesisType: report.thesis_type ?? null,
    language: report.language ?? null,
    license: report.license ?? null,
    program: report.program ?? null,
    faculty: report.faculty ?? null,
    subject: report.subject ?? null,
    cohort: report.cohort ?? null,
    academicYear: report.academic_year ?? null,
    authorNames: report.author_names ?? null,
    advisorName: report.advisor_name ?? null,
    coAdvisorName: report.co_advisor_name ?? null,
    publishedAt: report.published_at ?? null,
    defenseDate: report.defense_date ?? null,
    submittedDate: report.submitted_date ?? null,
    abstract: report.abstract ?? null,
    keywords: report.keywords ?? [],
    references: report.references ?? null,
    coverUrl: report.cover_url ?? null,
    coverAltText: report.cover_alt_text ?? null,
    fileUrl: location?.fileUrl ?? null,
    fileSizeKb: report.file_size_kb ?? null,
    supplementaryFiles: (location?.supplementaryFiles ?? []) as SupplementaryFile[],
    status: normalizeStatus(report.status),
    scheduledAt: report.scheduled_at ?? null,
    seoTitle: report.seo_title ?? null,
    seoDescription: report.seo_description ?? null,
    ogImage: report.og_image ?? null,
    // 0160. Absent before the migration (the row is `select *`), which reads
    // as "none recorded" — and the form then leaves the columns out of its
    // save, so editing still works on a database the migration has not reached.
    titleKm: report.title_km ?? null,
    abstractKm: report.abstract_km ?? null,
    tableOfContents: sanitizeContents(report.table_of_contents) ?? [],
  };

  const t = await getTranslations("adminThesisForm");
  const isLive = report.is_published === true && (report.status == null || report.status === "published");

  return (
    /*
      Breadcrumb, heading, tabs, context sidebar and action bar all come from
      FormShell inside ThesisForm — the sidebar previews the form's own live
      state, so it cannot be assembled here. The route stays a data loader.

      The thesis is named in the heading: the page used to open with a bare
      "Update details for this thesis", so an administrator arriving from a list
      of near-identical titles had to scroll into the form to confirm they were
      on the right record.
    */
    <ThesisForm
      initial={initial}
      institution={(await getOrgIdentity()).institutionName}
      pageTitle={
        <span className="flex flex-wrap items-center gap-x-3 gap-y-2">
          <span className="min-w-0">{report.title?.trim() || t("untitledThesis")}</span>
          <StatusBadge tone={STATUS_TONES[normalizeStatus(report.status)]}>
            {STATUS_LABELS[normalizeStatus(report.status)]}
          </StatusBadge>
        </span>
      }
      pageDescription={t("editSubtitle")}
      headerActions={
        isLive && report.slug ? (
          <a
            href={`/theses/${report.slug}`}
            target="_blank"
            rel="noopener noreferrer"
            className={BTN_SECONDARY}
          >
            <ExternalLink className="h-4 w-4" aria-hidden="true" />
            {t("viewPublicPage")}
            <span className="sr-only"> — {t("opensInNewTab")}</span>
          </a>
        ) : null
      }
      reviewPanel={
        <div className="space-y-6">
          <ThesisVerifyPanel
            thesisId={report.id}
            quality={quality}
            status={normalizeStatus(report.status)}
            verifiedAt={report.verified_at ?? null}
            verifierName={verifierName}
          />
          <DownloadAccessCard
            thesisId={report.id}
            isPublished={isLive}
            downloadCount={report.download_count ?? 0}
            rank={rank}
            currentOverride={currentOverride}
            reason={report.download_override_reason ?? null}
            updatedAt={report.download_override_updated_at ?? null}
            updatedByName={updatedByName}
          />
          {THESIS_FULLTEXT_PUBLIC && (
            <OpenAccessCard
              thesisId={report.id}
              slug={report.slug ?? null}
              isPublished={isLive}
              hasFile={report.has_file === true}
              hasLicense={Boolean(report.license && report.license !== "unknown")}
              blocked={report.download_override === "block"}
              currentAccess={report.access === "open" ? "open" : "restricted"}
              consentAt={report.access_consent_at ?? null}
            />
          )}
        </div>
      }
    />
  );
}
