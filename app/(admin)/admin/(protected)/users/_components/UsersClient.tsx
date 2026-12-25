"use client";

import { useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { Upload, UserPlus } from "lucide-react";
import { PageHeader, PageTabs, useToast } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form/styles";
import Pagination from "@/components/ui/core/Pagination";
import UserToolbar from "@/components/admin/users/UserToolbar";
import UserFilters from "@/components/admin/users/UserFilters";
import UsersTable from "@/components/admin/users/UsersTable";
import UserStats from "@/components/admin/users/UserStats";
import { count as formatCount } from "@/components/admin/users/parts";
import BulkUserActionBar from "@/components/admin/users/BulkUserActionBar";
import UserDetailDrawer from "@/components/admin/users/UserDetailDrawer";
import AddUserDialog from "@/components/admin/users/AddUserDialog";
import { ConfirmDialog, RoleDialog } from "@/components/admin/users/dialogs";
import { UsersEmptyState, UsersNoResultsState } from "@/components/admin/users/states";
import type { UserActionIntent } from "@/components/admin/users/UserActionsMenu";
import ExportMenu from "@/components/admin/ExportMenu";
import { userLabel, type AccountStatus, type UserRow, type UsersSummary } from "@/lib/admin/users-shared";
import { type AppRole } from "@/lib/types/roles";
import {
  assignRole, bulkAssignRole, setUserStatus, sendPasswordReset, deleteUser, type ActionResult,
} from "@/app/(admin)/admin/(protected)/users/actions";

// Exports run server-side (/api/admin/users/export) so they cover the whole
// filtered result — not just the visible page — with Excel-safe encoding.
function buildExportHref(
  q: string | undefined,
  filterValue: { role: string; status: string; joined: string; sort: string },
  selectedIds?: string[],
): string {
  const params = new URLSearchParams();
  if (q) params.set("q", q);
  if (filterValue.role && filterValue.role !== "all") params.set("role", filterValue.role);
  if (filterValue.status && filterValue.status !== "all") params.set("status", filterValue.status);
  if (filterValue.joined && filterValue.joined !== "all") params.set("joined", filterValue.joined);
  if (filterValue.sort) params.set("sort", filterValue.sort);
  if (selectedIds?.length) params.set("ids", selectedIds.join(","));
  const qs = params.toString();
  return `/api/admin/users/export${qs ? `?${qs}` : ""}`;
}

type Pending =
  | { kind: "suspend" | "reset" | "delete"; user: UserRow }
  | { kind: "bulk-suspend" | "bulk-delete"; ids: string[] };

export default function UsersClient({
  rows,
  total,
  totalPages,
  currentPage,
  pageSize,
  searchParams,
  filterValue,
  currentUserId,
  callerCanAssignAdmin,
  canManageUsers,
  canInviteUsers,
  hasAnyAtAll,
  summary,
  statusCounts,
}: {
  rows: UserRow[];
  total: number;
  totalPages: number;
  currentPage: number;
  pageSize: number;
  searchParams: Record<string, string | undefined>;
  filterValue: { role: string; status: string; joined: string; sort: string };
  currentUserId: string;
  callerCanAssignAdmin: boolean;
  /**
   * `users: write`. Reading the directory and changing who is in it are
   * different capabilities: an account with `users: read` sees every row, the
   * filters, the stats and the export, and none of the controls that invite,
   * suspend, re-role or delete anyone. Each of those is re-checked in
   * ./actions.ts, which is the boundary.
   */
  canManageUsers: boolean;
  /** `users: write` too, but its own control: bringing new accounts INTO the
   *  directory is a different act from editing the ones already in it. */
  canInviteUsers: boolean;
  hasAnyAtAll: boolean;
  summary: UsersSummary;
  /** Accounts per status in the whole directory, whatever is filtered. */
  statusCounts: Record<AccountStatus, number>;
}) {
  const router = useRouter();
  const t = useTranslations("adminUsers");
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [selectedIds, setSelectedIds] = useState<Set<string>>(new Set());
  const [busyId, setBusyId] = useState<string | null>(null);
  const [bulkBusy, setBulkBusy] = useState(false);

  const [drawerUser, setDrawerUser] = useState<UserRow | null>(null);
  const [roleUser, setRoleUser] = useState<UserRow | null>(null);
  const [pending, setPending] = useState<Pending | null>(null);
  const [addMode, setAddMode] = useState<"invite" | "import" | null>(null);

  /* Three independent reasons a row may not be managed, and all three have to
     hold: the viewer needs write at all, nobody may act on their own account,
     and only a super admin may act on another super admin. */
  const canManage = (u: UserRow) => {
    if (!canManageUsers) return false;
    if (u.id === currentUserId) return false;
    const targetSuper = u.isSuperAdmin || u.role === "super_admin";
    return !targetSuper || callerCanAssignAdmin;
  };

  function refresh() {
    startTransition(() => router.refresh());
  }

  async function run(id: string, fn: () => Promise<ActionResult>, successMsg?: string) {
    setBusyId(id);
    try {
      const r = await fn();
      if (!r.success) toast.error(r.error ?? t("toasts.failed"));
      else { if (successMsg) toast.success(successMsg); refresh(); }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("toasts.failed"));
    } finally {
      setBusyId(null);
    }
  }

  async function runBulk(fn: () => Promise<ActionResult>, successMsg?: string) {
    setBulkBusy(true);
    try {
      const r = await fn();
      if (!r.success) toast.error(r.error ?? t("toasts.bulkFailed"));
      else if (successMsg) toast.success(successMsg);
      if (r.error && r.success) toast.warning(r.error);
      setSelectedIds(new Set());
      refresh();
    } catch (e) {
      toast.error(e instanceof Error ? e.message : t("toasts.bulkFailed"));
    } finally {
      setBulkBusy(false);
    }
  }

  function handleIntent(user: UserRow, intent: UserActionIntent) {
    switch (intent) {
      case "view": setDrawerUser(user); break;
      case "assignRole": setRoleUser(user); break;
      case "activate": run(user.id, () => setUserStatus(user.id, "activate"), t("toasts.reactivated")); break;
      case "resetPassword": setPending({ kind: "reset", user }); break;
      case "suspend": setPending({ kind: "suspend", user }); break;
      case "delete": setPending({ kind: "delete", user }); break;
    }
  }

  const toggleSelect = (id: string) =>
    setSelectedIds((prev) => { const n = new Set(prev); if (n.has(id)) n.delete(id); else n.add(id); return n; });
  const toggleSelectAll = () =>
    setSelectedIds((prev) => (prev.size === rows.length ? new Set() : new Set(rows.map((r) => r.id))));

  const selectedRows = rows.filter((r) => selectedIds.has(r.id));
  const hasActiveFilters = Boolean(
    searchParams.q || (filterValue.role && filterValue.role !== "all") || (filterValue.status && filterValue.status !== "all") ||
    (filterValue.joined && filterValue.joined !== "all"),
  );

  async function confirmPending() {
    if (!pending) return;
    if (pending.kind === "reset") { setPending(null); await run(pending.user.id, () => sendPasswordReset(pending.user.id), t("toasts.resetSent")); return; }
    if (pending.kind === "suspend") { setPending(null); await run(pending.user.id, () => setUserStatus(pending.user.id, "suspend"), t("toasts.suspended")); return; }
    if (pending.kind === "delete") { setPending(null); if (drawerUser?.id === pending.user.id) setDrawerUser(null); await run(pending.user.id, () => deleteUser(pending.user.id), t("toasts.deleted")); return; }
    if (pending.kind === "bulk-suspend") {
      const ids = pending.ids; setPending(null);
      await runBulk(async () => {
        let failed = 0;
        for (const id of ids) { const r = await setUserStatus(id, "suspend"); if (!r.success) failed++; }
        return failed ? { success: failed < ids.length, error: t("toasts.someFailed", { count: failed }) } : { success: true };
      }, t("toasts.bulkSuspended"));
      return;
    }
    if (pending.kind === "bulk-delete") {
      const ids = pending.ids; setPending(null);
      await runBulk(async () => {
        let failed = 0;
        for (const id of ids) { const r = await deleteUser(id); if (!r.success) failed++; }
        return failed ? { success: failed < ids.length, error: t("toasts.someFailed", { count: failed }) } : { success: true };
      }, t("toasts.bulkDeleted"));
      return;
    }
  }

  /* The tabs are the role and status filters under other names, so each has the
     address the filters would give it, and a combination none of them stands
     for leaves no tab marked. */
  const { byRole } = summary;
  const tabs = [
    { key: "all", label: t("tabs.all"), count: summary.total, href: "/admin/users" },
    {
      key: "team",
      label: t("tabs.team"),
      count: byRole.staff + byRole.librarian + byRole.admin + byRole.super_admin,
      href: "/admin/users?role=team",
    },
    { key: "pending", label: t("tabs.pending"), count: statusCounts.pending, href: "/admin/users?status=pending" },
    { key: "off", label: t("tabs.off"), count: statusCounts.disabled + statusCounts.blocked, href: "/admin/users?status=off" },
  ];
  const { role, status } = filterValue;
  const activeTab =
    role === "all" && status === "all" ? "all"
    : role === "team" && status === "all" ? "team"
    : role === "all" && (status === "pending" || status === "off") ? status
    : "";

  return (
    <div className="ppl adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <ExportMenu
              href={buildExportHref(
                searchParams.q,
                filterValue,
                selectedRows.length ? selectedRows.map((r) => r.id) : undefined,
              )}
              recordCount={selectedRows.length || total}
              buttonClassName={BTN_SECONDARY}
              menuAlign="left"
            />
            {canInviteUsers && (
              <>
                <button type="button" onClick={() => setAddMode("import")} className={BTN_SECONDARY}>
                  <Upload size={17} aria-hidden="true" /> {t("toolbar.import")}
                </button>
                <button type="button" onClick={() => setAddMode("invite")} className={BTN_PRIMARY}>
                  <UserPlus size={17} aria-hidden="true" /> {t("toolbar.addUser")}
                </button>
              </>
            )}
          </>
        }
      />
      <UserStats summary={summary} active={statusCounts.active} />
      <PageTabs tabs={tabs} active={activeTab} label={t("tabs.label")} format={formatCount} />

      <UserToolbar totalItems={total} hasActiveFilters={hasActiveFilters}>
        <UserFilters value={filterValue} />
      </UserToolbar>

      {/* Every control on the bulk bar assigns a role, suspends or deletes. */}
      {canManageUsers && (
        <BulkUserActionBar
          count={selectedIds.size}
          busy={bulkBusy}
          canAssignAdmin={callerCanAssignAdmin}
          onAssignRole={(r: AppRole) => runBulk(() => bulkAssignRole(Array.from(selectedIds), r), t("toasts.rolesUpdated"))}
          onSuspend={() => setPending({ kind: "bulk-suspend", ids: Array.from(selectedIds) })}
          onDelete={() => setPending({ kind: "bulk-delete", ids: Array.from(selectedIds) })}
          exportMenu={
            <ExportMenu
              href={buildExportHref(searchParams.q, filterValue, selectedRows.map((r) => r.id))}
              recordCount={selectedRows.length}
              buttonClassName="adm-link"
            />
          }
          onClear={() => setSelectedIds(new Set())}
        />
      )}

      {rows.length === 0 ? (
        hasAnyAtAll ? <UsersNoResultsState /> : <UsersEmptyState />
      ) : (
        <UsersTable
          rows={rows}
          selectedIds={selectedIds}
          allSelected={selectedIds.size > 0 && selectedIds.size === rows.length}
          busyId={busyId}
          currentUserId={currentUserId}
          callerCanAssignAdmin={callerCanAssignAdmin}
          canManageUsers={canManageUsers}
          onToggleSelect={toggleSelect}
          onToggleSelectAll={toggleSelectAll}
          onOpen={setDrawerUser}
          onIntent={handleIntent}
        />
      )}

      <div className="ppl-pages">
        <Pagination
          currentPage={currentPage}
          totalPages={totalPages}
          totalItems={total}
          pageSize={pageSize}
          searchParams={searchParams}
          basePath="/admin/users"
        />
      </div>

      {/* Drawer */}
      {drawerUser && (
        <UserDetailDrawer
          key={drawerUser.id}
          user={drawerUser}
          canManage={canManage(drawerUser)}
          onClose={() => setDrawerUser(null)}
          onIntent={(intent) => handleIntent(drawerUser, intent)}
        />
      )}

      {/* Dialogs */}
      {roleUser && (
        <RoleDialog
          user={roleUser}
          canAssignAdmin={callerCanAssignAdmin}
          busy={busyId === roleUser.id}
          onCancel={() => setRoleUser(null)}
          onConfirm={async (role) => { const u = roleUser; setRoleUser(null); await run(u.id, () => assignRole(u.id, role), t("toasts.roleUpdated")); }}
        />
      )}

      {pending && (
        <ConfirmDialog
          busy={bulkBusy || busyId !== null}
          danger={pending.kind === "delete" || pending.kind === "bulk-delete"}
          title={
            pending.kind === "reset" ? t("confirm.resetTitle")
            : pending.kind === "suspend" ? t("confirm.suspendTitle")
            : pending.kind === "delete" ? t("confirm.deleteTitle")
            : pending.kind === "bulk-suspend" ? t("confirm.bulkSuspendTitle", { count: "ids" in pending ? pending.ids.length : 0 })
            : t("confirm.bulkDeleteTitle", { count: "ids" in pending ? pending.ids.length : 0 })
          }
          body={
            pending.kind === "reset" ? t("confirm.resetBody", { email: pending.user.email ?? "" })
            : pending.kind === "suspend" ? t("confirm.suspendBody")
            : pending.kind === "delete" ? t("confirm.deleteBody", { name: userLabel(pending.user) })
            : pending.kind === "bulk-suspend" ? t("confirm.bulkSuspendBody")
            : t("confirm.bulkDeleteBody")
          }
          confirmLabel={
            pending.kind === "reset" ? t("confirm.sendEmail")
            : pending.kind === "suspend" || pending.kind === "bulk-suspend" ? t("confirm.suspend")
            : t("confirm.delete")
          }
          onCancel={() => setPending(null)}
          onConfirm={confirmPending}
        />
      )}

      {canInviteUsers && addMode && (
        <AddUserDialog mode={addMode} canAssignAdmin={callerCanAssignAdmin} onClose={() => setAddMode(null)} />
      )}
    </div>
  );
}
