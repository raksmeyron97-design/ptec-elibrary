import { useTranslations } from "next-intl";
import type { AppRole } from "@/lib/types/roles";
import type { AccountStatus } from "@/lib/admin/users-shared";

export function RoleBadge({ role }: { role: AppRole }) {
  const t = useTranslations("adminUsers.roles");
  return <span>{t(role)}</span>;
}

const STATUS_CLASS: Record<AccountStatus, string> = {
  active: "adm-word--ok",
  pending: "adm-word--wait",
  disabled: "adm-word--plain",
  blocked: "adm-word--bad",
};

export function StatusBadge({ status }: { status: AccountStatus }) {
  const t = useTranslations("adminUsers.status");
  return <span className={`adm-word ${STATUS_CLASS[status]}`}>{t(status)}</span>;
}
