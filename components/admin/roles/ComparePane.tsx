"use client";

import { useTranslations } from "next-intl";
import { ChevronDown, Lock, SearchX } from "lucide-react";
import type { AppRole } from "@/lib/types/roles";
import {
  isLockedRole,
  levelAt,
  rowDiffersAcrossRoles,
  type PermMatrix,
  type PermissionGroup,
} from "@/lib/admin/roles-shared";
import { EmptyState } from "@/components/admin/kit";
import { PermWord } from "./PermControl";
import { useResourceText } from "./useResourceText";

/**
 * Every role, side by side, for reading only: "who can do what?". A role's
 * name at the head of its column opens that role, where access is changed. On
 * a phone each feature becomes a block that lists the roles.
 */
export default function ComparePane({
  allRoles,
  roleCounts,
  groups,
  draft,
  toolbar,
  onPickRole,
  onReset,
  highlightDiffs,
  openGroups,
  onToggleGroup,
}: {
  allRoles: AppRole[];
  roleCounts: Record<AppRole, number>;
  groups: PermissionGroup[];
  draft: PermMatrix;
  toolbar: React.ReactNode;
  onPickRole: (role: AppRole) => void;
  onReset: () => void;
  /** Mark the features where the roles disagree. */
  highlightDiffs: boolean;
  openGroups: Record<string, boolean>;
  onToggleGroup: (id: string) => void;
}) {
  const t = useTranslations("adminRoles.matrix");
  const tCompare = useTranslations("adminRoles.compare");
  const tPane = useTranslations("adminRoles.pane");
  const tGroups = useTranslations("adminRoles.groups");
  const tOverview = useTranslations("adminRoles.overview");
  const tRoles = useTranslations("adminUsers.roles");
  const res = useResourceText();

  return (
    <>
      <div className="role-head role-head--compare">
        <div>
          <h2>{tCompare("title")}</h2>
          <div>{tCompare("subtitle")}</div>
        </div>
      </div>
      {toolbar}

      {groups.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title={t("noMatchesTitle")}
          description={t("noMatchesBody")}
          action={
            <button type="button" onClick={onReset} className="adm-link">
              {tPane("showAll")}
            </button>
          }
        />
      ) : (
        <table className="adm-table role-compare">
          <caption className="sr-only">{t("caption")}</caption>
          <thead>
            <tr>
              <th scope="col">{t("feature")}</th>
              {allRoles.map((role) => (
                <th key={role} scope="col">
                  <button
                    type="button"
                    onClick={() => onPickRole(role)}
                    title={tCompare(isLockedRole(role) ? "openLocked" : "openRole", { role: tRoles(role) })}
                    className="ppl-name"
                  >
                    {tRoles(role)}
                    {isLockedRole(role) && <Lock size={14} aria-hidden="true" />}
                  </button>
                  <div>{tOverview("userCount", { count: roleCounts[role] ?? 0 })}</div>
                </th>
              ))}
            </tr>
          </thead>
          {groups.map((group) => {
            const open = openGroups[group.id] !== false;
            return (
              <tbody key={group.id}>
                <tr className="role-compare-group">
                  <th colSpan={allRoles.length + 1} scope="colgroup">
                    <button type="button" onClick={() => onToggleGroup(group.id)} aria-expanded={open}>
                      {tGroups(group.id)} <ChevronDown aria-hidden="true" />
                    </button>
                  </th>
                </tr>
                {open &&
                  group.resources.map((resource) => {
                    const marked = highlightDiffs && rowDiffersAcrossRoles(draft, allRoles, resource.key);
                    return (
                      <tr key={resource.key} data-differs={marked || undefined}>
                        <th scope="row">
                          <b>{res.label(resource.key)}</b>
                          <div className="ppl-sub">{res.description(resource.key)}</div>
                        </th>
                        {allRoles.map((role) => (
                          <td key={role} data-label={tRoles(role)}>
                            <PermWord level={isLockedRole(role) ? "write" : levelAt(draft, role, resource.key)} />
                          </td>
                        ))}
                      </tr>
                    );
                  })}
              </tbody>
            );
          })}
        </table>
      )}
    </>
  );
}
