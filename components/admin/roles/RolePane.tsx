"use client";

import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown, Pencil, SearchX } from "lucide-react";
import type { AppRole, PermLevel } from "@/lib/types/roles";
import {
  LEVEL_ORDER,
  accessSummary,
  groupLevel,
  groupResourceKeys,
  isLockedRole,
  levelAt,
  type BulkIntent,
  type PermMatrix,
  type PermissionGroup,
} from "@/lib/admin/roles-shared";
import { isElevatedResource } from "@/lib/admin/access-policy";
import { EmptyState } from "@/components/admin/kit";
import { BTN_PRIMARY } from "@/components/admin/kit/form/styles";
import { useAdminViewerIsSuperAdmin } from "@/components/admin/access/AdminCapabilities";
import { LEVEL_ICON } from "./icons";
import ResourceAccessNote from "./ResourceAccessNote";
import { PermChoice, PermMarks } from "./PermControl";
import RoleActionsMenu from "./RoleActionsMenu";
import { useResourceText } from "./useResourceText";

/**
 * One role, every feature: the only place where permissions change.
 *
 * Reading and editing look the same, three columns with a mark under the level,
 * so nothing moves when editing starts. Edits collect across roles: another
 * role keeps the draft and the edit mode, and the bar at the foot saves the lot.
 */
export default function RolePane({
  role,
  allRoles,
  userCount,
  groups,
  draft,
  baseline,
  editMode,
  toolbar,
  onEdit,
  onChange,
  onSetGroup,
  onBulkIntent,
  onReset,
  openGroups,
  onToggleGroup,
}: {
  role: AppRole;
  allRoles: AppRole[];
  userCount: number;
  /** The features left by the search and the filters. */
  groups: PermissionGroup[];
  draft: PermMatrix;
  baseline: PermMatrix;
  editMode: boolean;
  /** Search and filters, drawn between the role's heading and its features. */
  toolbar: React.ReactNode;
  onEdit: () => void;
  onChange: (role: AppRole, resource: string, level: PermLevel) => void;
  onSetGroup: (role: AppRole, groupId: string, level: PermLevel) => void;
  onBulkIntent: (intent: BulkIntent) => void;
  onReset: () => void;
  openGroups: Record<string, boolean>;
  onToggleGroup: (id: string) => void;
}) {
  const t = useTranslations("adminRoles.pane");
  const tMatrix = useTranslations("adminRoles.matrix");
  const tLevels = useTranslations("adminRoles.levels");
  const tGroups = useTranslations("adminRoles.groups");
  const tGroupDesc = useTranslations("adminRoles.groupDescriptions");
  const tOverview = useTranslations("adminRoles.overview");
  const tBulk = useTranslations("adminRoles.bulk");
  const tMeaning = useTranslations("adminRoles.semantics");
  const tRoles = useTranslations("adminUsers.roles");
  const tRoleDesc = useTranslations("adminUsers.roleDescriptions");
  const res = useResourceText();
  /* Only a super admin may move the `roles` row (delegation is not transitive:
     ROLES_DELEGATION_RULES). A delegated administrator sees that row as marks
     with the reason beside it, not a control the server would refuse. */
  const viewerIsSuperAdmin = useAdminViewerIsSuperAdmin();

  const locked = isLockedRole(role);
  const editable = editMode && !locked;
  const { write, read, none } = accessSummary(draft, role);

  return (
    <>
      <div className="role-head">
        <div>
          <h2>{tRoles(role)}</h2>
          <div>{tRoleDesc(role)}</div>
          <div className="role-sums">
            <span>{tOverview("fullCount", { count: locked ? write + read + none : write })}</span>
            <span>{tOverview("readCount", { count: locked ? 0 : read })}</span>
            <span>{t("noneCount", { count: locked ? 0 : none })}</span>
          </div>
          <div>
            {tOverview("userCount", { count: userCount })}.{" "}
            <Link href={`/admin/users?role=${role}`} className="role-link">{t("viewUsers")}</Link>
          </div>
        </div>
        {!locked &&
          (editMode ? (
            <RoleActionsMenu role={role} allRoles={allRoles} onIntent={onBulkIntent} />
          ) : (
            <button type="button" onClick={onEdit} className={BTN_PRIMARY}>
              <Pencil size={17} aria-hidden="true" />
              {t("editAccess")}
            </button>
          ))}
      </div>

      {/* A control that is not there needs its reason: this is a rule, not a fault. */}
      {locked && (
        <div className="af-note">
          <b>{t("protectedTitle")}</b> {t("protectedBody")}
        </div>
      )}

      {toolbar}

      {groups.length === 0 ? (
        <EmptyState
          icon={<SearchX />}
          title={tMatrix("noMatchesTitle")}
          description={tMatrix("noMatchesBody")}
          action={
            <button type="button" onClick={onReset} className="adm-link">
              {t("showAll")}
            </button>
          }
        />
      ) : (
        <>
          <div className="role-columns" aria-hidden="true">
            <span>{tMatrix("feature")}</span>
            <span className="role-levels">
              {LEVEL_ORDER.map((level) => {
                const Icon = LEVEL_ICON[level];
                return (
                  <span key={level} title={tMeaning(`${level}Detail`)}>
                    <Icon /> {tLevels(`${level}Short`)}
                  </span>
                );
              })}
            </span>
          </div>

          {groups.map((group) => {
            const open = openGroups[group.id] !== false; // open by default
            const current = groupLevel(draft, role, groupResourceKeys(group.id));
            return (
              <section key={group.id} aria-label={tGroups(group.id)} className="role-group">
                <div className="role-group-head">
                  <button type="button" onClick={() => onToggleGroup(group.id)} aria-expanded={open}>
                    <span>
                      <b>{tGroups(group.id)}</b>
                      <small>{tGroupDesc(group.id)}</small>
                    </span>
                    <ChevronDown aria-hidden="true" />
                  </button>
                  {/* The whole group at once, under the column it sets. */}
                  {editable && (
                    <span className="role-levels">
                      {LEVEL_ORDER.map((level) => (
                        <button
                          key={level}
                          type="button"
                          onClick={() => onSetGroup(role, group.id, level)}
                          aria-pressed={current === level}
                          aria-label={tBulk("setGroupTo", { group: tGroups(group.id), level: tLevels(level) })}
                          title={tBulk("setGroupTo", { group: tGroups(group.id), level: tLevels(level) })}
                        >
                          {tBulk("all")}
                        </button>
                      ))}
                    </span>
                  )}
                </div>

                {open && (
                  <ul>
                    {group.resources.map((resource) => {
                      const elevated = isElevatedResource(resource.key);
                      const level = locked ? "write" : levelAt(draft, role, resource.key);
                      const was = levelAt(baseline, role, resource.key);
                      const rowEditable = editable && !locked && (!elevated || viewerIsSuperAdmin);
                      const dirty = rowEditable && level !== was;
                      const label = res.label(resource.key);
                      return (
                        <li key={resource.key} data-dirty={dirty || undefined}>
                          <div>
                            <ResourceAccessNote
                              resource={resource.key}
                              label={label}
                              description={res.description(resource.key)}
                              level={level}
                              elevated={elevated}
                              delegatable={viewerIsSuperAdmin}
                            />
                            {/* What it was, not only that it moved. */}
                            {dirty && (
                              <div className="adm-word adm-word--wait">
                                {t("wasLevel", { level: tLevels(`${was}Short`) })}
                              </div>
                            )}
                          </div>
                          {rowEditable ? (
                            <PermChoice
                              value={level}
                              dirty={dirty}
                              onChange={(next) => onChange(role, resource.key, next)}
                              ariaLabel={tMatrix("permFor", { feature: label, role: tRoles(role) })}
                            />
                          ) : (
                            <PermMarks level={level} />
                          )}
                        </li>
                      );
                    })}
                  </ul>
                )}
              </section>
            );
          })}

          <section className="ppl-part" aria-label={tMeaning("legendLabel")}>
            <h3 className="ppl-h">{tMeaning("legendLabel")}</h3>
            <dl className="ppl-facts">
              {LEVEL_ORDER.map((level) => (
                <div key={level}>
                  <dt>{tLevels(level)}</dt>
                  <dd>{tMeaning(`${level}Detail`)}</dd>
                </div>
              ))}
            </dl>
          </section>
        </>
      )}
    </>
  );
}
