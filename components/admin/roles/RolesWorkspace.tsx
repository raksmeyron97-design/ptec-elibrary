"use client";

import { useCallback, useMemo, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Users } from "lucide-react";
import type { AppRole, PermLevel } from "@/lib/types/roles";
import {
  PERMISSION_GROUPS,
  changesByRole,
  countRoleChanges,
  diffMatrix,
  groupResourceKeys,
  isLockedRole,
  levelAt,
  previewBulk,
  rowDiffersAcrossRoles,
  setLevels,
  toConflictItems,
  visibleGroups,
  ALL_RESOURCE_KEYS,
  type BulkIntent,
  type ConflictChoice,
  type ConflictItem,
  type PermChange,
  type PermMatrix,
} from "@/lib/admin/roles-shared";
import { saveRolePermissions } from "@/app/(admin)/admin/(protected)/roles/actions";
import { ConfirmDialog, PageHeader, PageTabs } from "@/components/admin/kit";
import { BTN_PRIMARY } from "@/components/admin/kit/form/styles";
import { plainDate } from "@/components/admin/users/parts";
import RolesStats from "./RolesStats";
import RoleRail, { type RailSelection } from "./RoleRail";
import RolePane from "./RolePane";
import ComparePane from "./ComparePane";
import PermissionToolbar from "./PermissionToolbar";
import EditActionBar, { type SaveState } from "./EditActionBar";
import ChangeReviewDialog from "./ChangeReviewDialog";
import { useResourceText } from "./useResourceText";
import ConflictDialog, { conflictKey } from "./ConflictDialog";
import { useUnsavedGuard } from "./useUnsavedGuard";

const ALL_GROUP_IDS = PERMISSION_GROUPS.map((g) => g.id);

/** What the confirmation dialog is currently asking about. */
type Pending =
  | { kind: "discard" }
  | { kind: "leave"; href: string }
  | { kind: "bulk"; role: AppRole; intent: BulkIntent; next: PermMatrix; count: number }
  | null;

/**
 * Role Management, as a workspace rather than one editable grid.
 *
 * Two views: one role's access (the only place permissions change), and every
 * role side by side, read-only, for "who can do what?". Edits accumulate in a draft across roles, and the
 * single write happens after the review sheet — see EditActionBar and
 * ChangeReviewDialog for why that path is not optional.
 */
export default function RolesWorkspace({
  allRoles,
  roleCounts,
  totalUsers,
  initialMatrix,
  defaultMatrix,
  lastUpdatedAt,
  lastUpdatedBy,
}: {
  allRoles: AppRole[];
  roleCounts: Record<AppRole, number>;
  totalUsers: number;
  initialMatrix: PermMatrix;
  /** The shipped baseline (`DEFAULT_PERMISSIONS`), for "reset this role". */
  defaultMatrix: Record<AppRole, Record<string, PermLevel>>;
  lastUpdatedAt: string | null;
  lastUpdatedBy: string | null;
}) {
  const router = useRouter();
  const locale = useLocale();
  const t = useTranslations("adminRoles.workspace");
  const tHeader = useTranslations("adminRoles.header");
  const tToolbar = useTranslations("adminRoles.toolbar");
  const tBulk = useTranslations("adminRoles.bulk");
  const tRoles = useTranslations("adminUsers.roles");
  const [, startTransition] = useTransition();

  // Role-first: the page opens on a role, never on the comparison grid. The
  // landing role is the first non-locked one in catalogue order — deterministic
  // regardless of who happens to hold what, and the least privileged, so the
  // view you arrive in is the one where a stray click matters least.
  const firstEditableRole = allRoles.find((role) => !isLockedRole(role)) ?? allRoles[0];
  const [selection, setSelection] = useState<RailSelection>(firstEditableRole);
  // The role that "One role" goes back to.
  const [lastRole, setLastRole] = useState<AppRole>(firstEditableRole);
  const [editing, setEditing] = useState(false);
  const [baseline, setBaseline] = useState<PermMatrix>(initialMatrix);
  const [draft, setDraft] = useState<PermMatrix>(initialMatrix);

  const [saveState, setSaveState] = useState<SaveState>("idle");
  const [saveMessage, setSaveMessage] = useState<string | null>(null);
  const [reviewOpen, setReviewOpen] = useState(false);
  const [updatedLabel, setUpdatedLabel] = useState(lastUpdatedAt ? plainDate(lastUpdatedAt, locale) : null);

  const [conflicts, setConflicts] = useState<ConflictItem[] | null>(null);
  const [conflictChoices, setConflictChoices] = useState<Record<string, ConflictChoice>>({});
  const [pending, setPending] = useState<Pending>(null);
  /** Transient line for outcomes with no dialog of their own. */
  const [notice, setNotice] = useState<string | null>(null);

  const [query, setQuery] = useState("");
  const [category, setCategory] = useState("all");
  /** Compare view: mark the features where roles disagree. */
  const [diffOnly, setDiffOnly] = useState(false);
  /** One role: only what is not as it shipped. */
  const [changedOnly, setChangedOnly] = useState(false);
  const [openGroups, setOpenGroups] = useState<Record<string, boolean>>({});

  const changes = useMemo(() => diffMatrix(baseline, draft, allRoles), [baseline, draft, allRoles]);
  const changeCount = changes.length;
  const perRole = useMemo(
    () => changesByRole(changes, allRoles).map((b) => ({ role: b.role, count: b.changes.length })),
    [changes, allRoles],
  );
  const pendingByRole = useMemo(
    () => Object.fromEntries(perRole.map(({ role, count }) => [role, count])),
    [perRole],
  );

  const allExpanded = ALL_GROUP_IDS.every((id) => openGroups[id] !== false);
  const comparing = selection === "compare";
  const only = comparing ? diffOnly : changedOnly;
  const hasActiveFilters = query.trim() !== "" || category !== "all" || only || !allExpanded;

  const res = useResourceText();
  /** The features on screen. The panes and the count above them read this list. */
  const groups = useMemo(() => {
    const found = visibleGroups(category, query, res.search);
    if (selection === "compare" || !changedOnly) return found;
    return found
      .map((g) => ({
        ...g,
        resources: g.resources.filter((r) => levelAt(draft, selection, r.key) !== (defaultMatrix[selection]?.[r.key] ?? "none")),
      }))
      .filter((g) => g.resources.length > 0);
  }, [category, query, res, selection, changedOnly, draft, defaultMatrix]);
  const visibleKeys = useMemo(() => groups.flatMap((g) => g.resources.map((r) => r.key)), [groups]);
  const differingCount = useMemo(
    () => ALL_RESOURCE_KEYS.filter((key) => rowDiffersAcrossRoles(draft, allRoles, key)).length,
    [draft, allRoles],
  );
  const changedCount = useMemo(
    () =>
      selection === "compare"
        ? 0
        : ALL_RESOURCE_KEYS.filter((key) => levelAt(draft, selection, key) !== (defaultMatrix[selection]?.[key] ?? "none")).length,
    [draft, selection, defaultMatrix],
  );

  // ── Draft edits ──────────────────────────────────────────────────────────
  function clearTransientStatus() {
    if (saveState !== "idle" && saveState !== "saving") {
      setSaveState("idle");
      setSaveMessage(null);
    }
  }

  function handleChange(role: AppRole, resource: string, level: PermLevel) {
    if (isLockedRole(role)) return;
    setDraft((prev) => ({ ...prev, [role]: { ...prev[role], [resource]: level } }));
    clearTransientStatus();
  }

  function handleSetGroup(role: AppRole, groupId: string, level: PermLevel) {
    setDraft((prev) => setLevels(prev, role, groupResourceKeys(groupId), level));
    clearTransientStatus();
  }

  /**
   * A bulk action is previewed, counted, and confirmed before it touches the
   * draft. Applying straight away was the tempting shape and the wrong one:
   * "copy Admin onto Staff" is one click that can move every resource at once,
   * and an editor who mis-picks the source has no way to tell from the result
   * which rows were already like that.
   */
  function requestBulk(role: AppRole, intent: BulkIntent) {
    const next = previewBulk(draft, role, intent, defaultMatrix);
    const count = countRoleChanges(draft, next, role);
    if (count === 0) {
      setSaveState("idle");
      setSaveMessage(null);
      setNotice(t("bulkNoChange"));
      return;
    }
    setNotice(null);
    setPending({ kind: "bulk", role, intent, next, count });
  }

  // ── Mode ─────────────────────────────────────────────────────────────────
  function enterEdit() {
    setEditing(true);
    setSaveState("idle");
    setSaveMessage(null);
  }

  function leaveEdit() {
    setDraft(baseline);
    setEditing(false);
    setSaveState("idle");
    setSaveMessage(null);
    setReviewOpen(false);
    setConflicts(null);
  }

  function requestDiscard() {
    if (changeCount === 0) {
      setEditing(false);
      return;
    }
    setPending({ kind: "discard" });
  }

  const interceptNavigation = useCallback((href: string) => {
    setPending({ kind: "leave", href });
  }, []);

  useUnsavedGuard(changeCount > 0, interceptNavigation);

  function resolvePending(confirmed: boolean) {
    const current = pending;
    setPending(null);
    if (!confirmed || !current) return;

    if (current.kind === "bulk") {
      setDraft(current.next);
      clearTransientStatus();
      return;
    }
    if (current.kind === "discard") {
      leaveEdit();
      return;
    }
    setDraft(baseline);
    setEditing(false);
    router.push(current.href);
  }

  function toggleGroup(id: string) {
    setOpenGroups((prev) => ({ ...prev, [id]: prev[id] === false ? true : false }));
  }

  function toggleExpandAll() {
    setOpenGroups(allExpanded ? Object.fromEntries(ALL_GROUP_IDS.map((id) => [id, false])) : {});
  }

  function resetFilters() {
    setQuery("");
    setCategory("all");
    setDiffOnly(false);
    setChangedOnly(false);
    setOpenGroups({});
  }

  // ── Save ─────────────────────────────────────────────────────────────────
  /**
   * `base` and `next` are passed in rather than read from state because the
   * conflict path rewrites both immediately before re-submitting, and a state
   * update is not visible to the call that scheduled it.
   */
  function performSave(base: PermMatrix, next: PermMatrix) {
    const payload: PermChange[] = diffMatrix(base, next, allRoles);

    if (payload.length === 0) {
      // Every conflicted cell was resolved in the other editor's favour.
      setBaseline(next);
      setDraft(next);
      setConflicts(null);
      setReviewOpen(false);
      setSaveState("success");
      setSaveMessage(t("nothingLeftToSave"));
      startTransition(() => router.refresh());
      return;
    }

    setSaveState("saving");
    setSaveMessage(null);

    startTransition(async () => {
      try {
        const result = await saveRolePermissions(payload);
        if (result.status === "ok") {
          setBaseline(next);
          setDraft(next);
          setConflicts(null);
          setReviewOpen(false);
          setSaveState("success");
          setSaveMessage(t("savedChanges", { count: payload.length }));
          setUpdatedLabel(t("justNow"));
          startTransition(() => router.refresh());
        } else if (result.status === "conflict") {
          const items = toConflictItems(result.conflicts, base);
          setBaseline(base);
          setDraft(next);
          setConflicts(items);
          // Default to the other editor's value: the safe assumption is that
          // the person who saved most recently knew something this session did
          // not, and "keep mine" is one click away per row.
          setConflictChoices(Object.fromEntries(items.map((i) => [conflictKey(i), "theirs"])));
          setReviewOpen(false);
          setSaveState("conflict");
          setSaveMessage(t("conflict", { count: result.conflicts.length }));
        } else {
          setSaveState("error");
          setSaveMessage(result.message || t("saveFailed"));
        }
      } catch (err) {
        setSaveState("error");
        setSaveMessage(err instanceof Error ? err.message : t("saveFailed"));
      }
    });
  }

  /**
   * Fold the conflict answers back into the matrices: every conflicted cell's
   * baseline becomes the value the database actually holds — which is what
   * makes the retry's optimistic-concurrency check pass — and a "take theirs"
   * cell moves the draft there too, dropping that change entirely.
   */
  function saveAfterConflicts() {
    if (!conflicts) return;
    let nextBaseline = baseline;
    let nextDraft = draft;
    for (const item of conflicts) {
      const choice = conflictChoices[conflictKey(item)] ?? "theirs";
      nextBaseline = setLevels(nextBaseline, item.role, [item.resource], item.theirs);
      if (choice === "theirs") {
        nextDraft = setLevels(nextDraft, item.role, [item.resource], item.theirs);
      }
    }
    setBaseline(nextBaseline);
    setDraft(nextDraft);
    performSave(nextBaseline, nextDraft);
  }

  // ── Render ───────────────────────────────────────────────────────────────
  const activeRole = selection === "compare" ? null : selection;

  /** Human name for a bulk action, for the confirmation's title. */
  function bulkLabel(intent: BulkIntent): string {
    if (intent.kind === "copy") return tBulk("copyFromRole", { role: tRoles(intent.source) });
    return intent.kind === "defaults" ? tBulk("resetDefaults") : tBulk("clearAll");
  }

  const confirmCopy =
    pending?.kind === "bulk"
      ? {
          title: bulkLabel(pending.intent),
          description: t("bulkBody", {
            count: pending.count,
            total: ALL_RESOURCE_KEYS.length,
            role: tRoles(pending.role),
          }),
          hint: t("bulkHint"),
          confirmLabel: t("bulkConfirm"),
        }
      : pending?.kind === "leave"
        ? {
            title: t("leaveTitle"),
            description: t("leaveBody", { count: changeCount }),
            hint: t("discardHint"),
            confirmLabel: t("leaveConfirm"),
          }
        : {
            title: t("discardTitle"),
            description: t("discardBody", { count: changeCount }),
            hint: t("discardHint"),
            confirmLabel: t("discardConfirm"),
          };

  function pickRole(role: AppRole) {
    setSelection(role);
    setLastRole(role);
    setNotice(null);
  }

  const toolbar = (
    <>
      <PermissionToolbar
        query={query}
        onQuery={setQuery}
        category={category}
        onCategory={setCategory}
        onlyLabel={
          comparing ? tToolbar("markDifferences", { count: differingCount }) : tToolbar("changedOnly", { count: changedCount })
        }
        only={only}
        onOnly={comparing ? setDiffOnly : setChangedOnly}
        allExpanded={allExpanded}
        onToggleExpand={toggleExpandAll}
        onReset={resetFilters}
        hasActiveFilters={hasActiveFilters}
        matchCount={visibleKeys.length}
        totalCount={ALL_RESOURCE_KEYS.length}
      />
      {notice && (
        <div className="af-note mb-3" role="status">
          {notice}
        </div>
      )}
    </>
  );

  return (
    <div className="ppl adm-page">
      <PageHeader
        title={tHeader("title")}
        description={tHeader("description")}
        actions={
          <Link href="/admin/users" className={BTN_PRIMARY}>
            <Users size={17} aria-hidden="true" />
            {tHeader("manageUserRoles")}
          </Link>
        }
      />

      <RolesStats
        roleCount={allRoles.length}
        permissionCount={ALL_RESOURCE_KEYS.length}
        totalUsers={totalUsers}
        panelUsers={allRoles.reduce((n, role) => n + (role === "reader" ? 0 : (roleCounts[role] ?? 0)), 0)}
        lastUpdatedLabel={updatedLabel}
        lastUpdatedBy={lastUpdatedBy}
      />

      <PageTabs
        label={t("viewAria")}
        active={comparing ? "compare" : "role"}
        tabs={[
          { key: "role", label: t("oneRole") },
          { key: "compare", label: t("compareRoles") },
        ]}
        onSelect={(key) => {
          setSelection(key === "compare" ? "compare" : lastRole);
          setNotice(null);
        }}
      />

      {activeRole ? (
        <div className="role-split">
          <RoleRail
            allRoles={allRoles}
            roleCounts={roleCounts}
            matrix={draft}
            selected={activeRole}
            pendingByRole={pendingByRole}
            onSelect={pickRole}
          />
          <section aria-label={t("matrixAria")} className="min-w-0">
            <RolePane
              role={activeRole}
              allRoles={allRoles}
              userCount={roleCounts[activeRole] ?? 0}
              groups={groups}
              draft={draft}
              baseline={baseline}
              editMode={editing}
              toolbar={toolbar}
              onEdit={enterEdit}
              onChange={handleChange}
              onSetGroup={handleSetGroup}
              onBulkIntent={(intent) => requestBulk(activeRole, intent)}
              onReset={resetFilters}
              openGroups={openGroups}
              onToggleGroup={toggleGroup}
            />
          </section>
        </div>
      ) : (
        <section aria-label={t("matrixAria")}>
          <ComparePane
            allRoles={allRoles}
            roleCounts={roleCounts}
            groups={groups}
            draft={draft}
            toolbar={toolbar}
            onPickRole={pickRole}
            onReset={resetFilters}
            highlightDiffs={diffOnly}
            openGroups={openGroups}
            onToggleGroup={toggleGroup}
          />
        </section>
      )}

      {editing && (
        <EditActionBar
          changeCount={changeCount}
          perRole={perRole}
          roleLabel={(role) => tRoles(role)}
          saveState={saveState}
          message={saveMessage}
          onReview={() => setReviewOpen(true)}
          onDiscard={requestDiscard}
        />
      )}

      <ChangeReviewDialog
        open={reviewOpen}
        changes={changes}
        allRoles={allRoles}
        saving={saveState === "saving"}
        onClose={() => setReviewOpen(false)}
        onConfirm={() => performSave(baseline, draft)}
      />

      <ConflictDialog
        open={conflicts !== null}
        items={conflicts ?? []}
        choices={conflictChoices}
        saving={saveState === "saving"}
        onChoose={(key, choice) => setConflictChoices((prev) => ({ ...prev, [key]: choice }))}
        onChooseAll={(choice) =>
          setConflictChoices(
            Object.fromEntries((conflicts ?? []).map((i) => [conflictKey(i), choice])),
          )
        }
        onClose={() => setConflicts(null)}
        onSaveAgain={saveAfterConflicts}
      />

      <ConfirmDialog
        open={pending !== null}
        // A bulk action is consequential but reversible (it only moves the
        // draft), so it asks in the neutral brand tone. Discarding work and
        // navigating away from it are the destructive ones.
        tone={pending?.kind === "bulk" ? "brand" : "danger"}
        title={confirmCopy.title}
        description={confirmCopy.description}
        hint={confirmCopy.hint}
        confirmLabel={confirmCopy.confirmLabel}
        cancelLabel={pending?.kind === "bulk" ? t("bulkCancel") : t("keepEditing")}
        onCancel={() => resolvePending(false)}
        onConfirm={() => resolvePending(true)}
      />
    </div>
  );
}
