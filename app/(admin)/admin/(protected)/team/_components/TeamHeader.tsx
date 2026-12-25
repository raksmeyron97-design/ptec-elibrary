"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { PageHeader } from "@/components/admin/kit";
import type { TeamCounts } from "./counts";

export type TeamTab = "members" | "sections" | "committee";

const HREF: Record<TeamTab, string> = {
  members: "/admin/team",
  sections: "/admin/team/sections",
  committee: "/admin/team/committee",
};

/** The band the pages of Library Team share. */
export function TeamHeader({
  title,
  description,
  publicHref,
  breadcrumb,
  children,
}: {
  title?: string;
  description?: React.ReactNode;
  /** What readers see of this page. */
  publicHref: "/about/team" | "/about/committee";
  breadcrumb?: React.ReactNode;
  /** The main action. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("adminTeam");
  return (
    <PageHeader
      breadcrumb={breadcrumb}
      title={title ?? t("title")}
      description={description ?? t("description")}
      actions={
        <>
          <a href={publicHref} target="_blank" rel="noopener noreferrer" className="adm-link ppl-band-link">
            <ExternalLink aria-hidden="true" />
            {t("viewPublic")}
          </a>
          {children}
        </>
      }
    />
  );
}

/**
 * Members, sections and the committee. Not a permission gate: each page checks
 * for itself. The sections tab is only left out for someone it would refuse.
 */
export function TeamTabs({ current, counts }: { current: TeamTab; counts: TeamCounts }) {
  const t = useTranslations("adminTeam");
  const canSections = useCan("team.sections");
  const tabs: TeamTab[] = canSections ? ["members", "sections", "committee"] : ["members", "committee"];
  return (
    <nav aria-label={t("tabs.label")} className="adm-tabs">
      {tabs.map((key) => (
        <Link key={key} href={HREF[key]} aria-current={key === current ? "page" : undefined} className="adm-tab">
          {t(`tabs.${key}`)}
          <span>{counts[key]}</span>
        </Link>
      ))}
    </nav>
  );
}
