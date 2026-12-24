import Image from "next/image";
import Link from "next/link";
import { useTranslations } from "next-intl";

/** The library's logo and its name in both languages, linking to the dashboard. */
export default function BrandMark({ rail = false }: { rail?: boolean }) {
  const t = useTranslations("adminShell.brand");
  return (
    <Link href="/admin" className="adm-brand focus-field" aria-label={t("home")}>
      <Image src="/logo_footer.webp" alt="" width={40} height={40} className="adm-brand-logo" />
      {!rail && (
        // The name is the same in both interface languages, as on the public site.
        <span className="adm-brand-name" aria-hidden="true">
          <span lang="km">{t("nameKm")}</span>
          <span lang="en">{t("nameEn")}</span>
        </span>
      )}
    </Link>
  );
}
