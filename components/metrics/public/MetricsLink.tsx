import { getTranslations } from "next-intl/server";
import { Link } from "@/i18n/navigation";
import { metricsLink } from "@/lib/metrics/public-address";
import type { MetricsKind } from "@/lib/metrics/types";

/** The quiet way from a record page to its figures. Nothing while the switch is off. */
export default async function MetricsLink({ kind, slug }: { kind: MetricsKind; slug: string }) {
  const href = metricsLink(kind, slug);
  if (!href) return null;
  const t = await getTranslations("publicMetrics");
  return (
    <p className="mt-1 text-[15px]">
      <Link href={href} prefetch={false} className="focus-field inline-flex min-h-11 items-center rounded-sm text-brand hover:underline lg:min-h-8">
        {t("tab")}
      </Link>
    </p>
  );
}
