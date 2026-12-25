"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ExternalLink } from "lucide-react";
import { PageHeader } from "@/components/admin/kit";
import { FormTabs, type FormTab } from "@/components/admin/kit/form";
import { RoleBadge } from "@/components/admin/users/badges";
import type { AppRole } from "@/lib/types/roles";
import AccountPanel, { Face } from "./profile/AccountPanel";
import PasswordPanel from "./profile/PasswordPanel";
import TeamPanel from "./profile/TeamPanel";
import type { TeamMemberData, TeamSectionData } from "./profile/types";

export type { TeamMemberData, TeamSectionData } from "./profile/types";

type Tab = "profile" | "security" | "team";
const TABS: Tab[] = ["profile", "security", "team"];

export default function AdminProfileClient({
  user,
  role,
  teamMember,
  sections,
  publicHref,
}: {
  user: { id: string; email: string; full_name: string | null; avatar_url: string | null };
  role: AppRole;
  teamMember: TeamMemberData | null;
  sections: TeamSectionData[];
  /** The reader's view of the team profile; null while it is not public. */
  publicHref: string | null;
}) {
  const t = useTranslations("adminProfile");
  const [tab, setTab] = useState<Tab>("profile");
  const [failed, setFailed] = useState<Partial<Record<Tab, boolean>>>({});

  const report = (key: Tab) => (bad: boolean) => setFailed((prev) => ({ ...prev, [key]: bad }));

  const panel = (key: Tab, children: React.ReactNode) => (
    // Every panel stays mounted, so what is typed survives a look at another tab.
    <div role="tabpanel" id={`me-panel-${key}`} aria-labelledby={`me-tab-${key}`} tabIndex={-1} hidden={tab !== key} className="me-panel">
      {children}
    </div>
  );

  return (
    <div className="ppl adm-page af-split me">
      <PageHeader
        title={t("title")}
        description={
          <>
            {t("description")}
            <div className="ppl-who me-who">
              <Face src={user.avatar_url} name={user.full_name || user.email} />
              <div>
                <b>{user.full_name || user.email}</b>
                <div className="ppl-who-line">
                  <em><RoleBadge role={role} /></em>
                  <span>{user.email}</span>
                </div>
              </div>
            </div>
          </>
        }
        actions={
          publicHref && (
            <a href={publicHref} target="_blank" rel="noopener noreferrer" className="adm-link ppl-band-link">
              <ExternalLink aria-hidden="true" />
              {t("viewPublic")}
            </a>
          )
        }
      />

      <FormTabs
        idPrefix="me"
        ariaLabel={t("title")}
        active={tab}
        onChange={setTab}
        tabs={TABS.map<FormTab<Tab>>((key) => ({
          key,
          label: t(`tabs.${key}`),
          state: failed[key] ? "error" : undefined,
          stateLabel: failed[key] ? t("tabs.failed") : undefined,
        }))}
      />

      {panel("profile", <AccountPanel user={user} onError={report("profile")} />)}
      {panel("security", <PasswordPanel onError={report("security")} />)}
      {panel(
        "team",
        teamMember ? (
          <TeamPanel member={teamMember} sections={sections} onError={report("team")} />
        ) : (
          <div className="af-empty">
            <b>{t("team.noneTitle")}</b>
            <p>{t("team.noneHint")}</p>
          </div>
        ),
      )}
    </div>
  );
}
