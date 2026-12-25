"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { FileText, SearchX, Plus } from "lucide-react";
import { EmptyState } from "@/components/admin/kit";
import { CanDo } from "@/components/admin/access/AdminCapabilities";

export function ThesisEmptyState() {
  const t = useTranslations("adminTheses.states");
  return (
    <EmptyState
      icon={<FileText />}
      title={t("emptyTitle")}
      description={t("emptyBody")}
      action={
        <CanDo action="theses.create">
          <Link
            href="/admin/theses/create"
            className="adm-btn adm-btn--main"
          >
            <Plus aria-hidden="true" /> {t("uploadCta")}
          </Link>
        </CanDo>
      }
    />
  );
}

export function ThesisNoResultsState() {
  const t = useTranslations("adminTheses.states");
  return (
    <EmptyState
      icon={<SearchX />}
      title={t("noResultsTitle")}
      description={t("noResultsBody")}
      action={
        <Link
          href="/admin/theses"
          className="adm-btn"
        >
          {t("clearFilters")}
        </Link>
      }
    />
  );
}
