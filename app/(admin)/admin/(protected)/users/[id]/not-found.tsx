import Link from "next/link";
import { getTranslations } from "next-intl/server";
import { UserX } from "lucide-react";
import { BTN_PRIMARY } from "@/components/admin/kit/form/styles";
import { EmptyState, PageHeader } from "@/components/admin/kit";

/** A profile id that resolves to no account. Distinct from a 403 (the panel's
 *  forbidden.tsx) and from a 500 (../error.tsx): this one is a fact about the
 *  URL, and the only useful exit is the directory. */
export default async function UserProfileNotFound() {
  const t = await getTranslations("adminUsers.profile");
  return (
    <div className="ppl adm-page">
      <PageHeader title={t("notFoundTitle")} />
      <EmptyState
        icon={<UserX />}
        title={t("notFoundTitle")}
        description={t("notFoundBody")}
        action={
          <Link
            href="/admin/users"
            className={BTN_PRIMARY}
          >
            {t("backToDirectory")}
          </Link>
        }
      />
    </div>
  );
}
