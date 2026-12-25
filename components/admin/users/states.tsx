import { Users, SearchX } from "lucide-react";
import { useTranslations } from "next-intl";
import { EmptyState } from "@/components/admin/kit";

export function UsersEmptyState() {
  const t = useTranslations("adminUsers.states");
  return (
    <EmptyState
      icon={<Users />}
      title={t("emptyTitle")}
      description={t("emptyBody")}
    />
  );
}

export function UsersNoResultsState() {
  const t = useTranslations("adminUsers.states");
  return (
    <EmptyState
      icon={<SearchX />}
      title={t("noResultsTitle")}
      description={t("noResultsBody")}
    />
  );
}
