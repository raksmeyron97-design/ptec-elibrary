import Link from "next/link";
import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink } from "lucide-react";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { Check, Finding } from "@/components/admin/insights/parts";
import type { ContributorTrustReport } from "@/lib/admin/contributor-trust-report";

// Read-only check of the author directory.
//
// It reports a decision that has ALREADY been taken automatically (a name that
// identifies nobody is withdrawn from the public directory, the sitemap and
// the author page's structured data) and one that has NOT (everything else);
// each row says which.
//
// There is deliberately no action beyond "open the page". Retiring or merging
// a contributor row changes URLs and re-attributes works; those live in the
// audited admin workflows that already own them.

export default async function ContributorTrustAudit({ data }: { data: ContributorTrustReport }) {
  const [t, locale] = await Promise.all([getTranslations("adminDataQuality.contributors"), getLocale()]);
  const nf = numberFormat(locale);
  const { findings, counts } = data;
  const total = counts.suppressed + counts.flagged;

  return (
    <Check
      title={t("title")}
      note={t("subtitle", { checked: nf.format(counts.checked) })}
      ok={findings.length === 0}
      result={
        findings.length === 0
          ? t("healthyTitle")
          : [
              counts.suppressed > 0 && t("suppressed", { count: nf.format(counts.suppressed) }),
              counts.flagged > 0 && t("flagged", { count: nf.format(counts.flagged) }),
            ]
              .filter(Boolean)
              .join(", ")
      }
    >
      {findings.length === 0 ? (
        <p>{t("healthyBody")}</p>
      ) : (
        <>
          <p>{t("note")}</p>
          {counts.worksAffected > 0 && <p>{t("worksAffected", { count: nf.format(counts.worksAffected) })}</p>}
          {total > findings.length && <p>{t("showing", { shown: nf.format(findings.length), total: nf.format(total) })}</p>}
          <ul className="ains-list">
            {findings.map((f) => (
              <Finding key={f.slug} title={f.name} note={`${t(`reason.${f.reason}`)}. ${t("works", { count: nf.format(f.workCount) })}`}>
                <span className={`adm-word adm-word--${f.trust === "invalid" ? "bad" : "wait"}`}>{t(`state.${f.trust}`)}</span>
                <Link
                  href={`/authors/${encodeURIComponent(f.slug)}`}
                  prefetch={false}
                  className="adm-act"
                  title={t("open")}
                  aria-label={t("openAria", { name: f.name })}
                >
                  <ExternalLink aria-hidden="true" />
                </Link>
              </Finding>
            ))}
          </ul>
        </>
      )}
    </Check>
  );
}
