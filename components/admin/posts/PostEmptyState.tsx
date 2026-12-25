"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { FileText, SearchX, Plus } from "lucide-react";
import { EmptyState } from "@/components/admin/kit";
import { CanDo } from "@/components/admin/access/AdminCapabilities";

export function PostEmptyState() {
  const t = useTranslations("adminPosts.states");
  return (
    <EmptyState
      icon={<FileText />}
      title={t("emptyTitle")}
      description={t("emptyBody")}
      action={
        <CanDo action="posts.create">
          <Link
            href="/admin/posts/new"
            className="adm-btn adm-btn--main"
          >
            <Plus aria-hidden="true" /> {t("createCta")}
          </Link>
        </CanDo>
      }
    />
  );
}

export function PostNoResultsState() {
  const t = useTranslations("adminPosts.states");
  return (
    <EmptyState
      icon={<SearchX />}
      title={t("noResultsTitle")}
      description={t("noResultsBody")}
      action={
        <Link
          href="/admin/posts"
          className="adm-btn"
        >
          {t("clearFilters")}
        </Link>
      }
    />
  );
}
