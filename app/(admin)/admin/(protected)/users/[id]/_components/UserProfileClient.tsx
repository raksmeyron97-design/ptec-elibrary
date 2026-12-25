"use client";

/**
 * `/admin/users/[id]` — one reader, in full.
 *
 * Layout: who it is in the band, tabs, and beside them the account's facts and
 * what may be done with it. Tabs are CLIENT state synced to the URL with `replaceState`, not
 * links: the whole profile arrived in one server pass, so a tab change is a
 * re-render, while the URL stays shareable and `?tab=access` still opens on the
 * right panel from a cold load. Pushing a history entry per tab would put four
 * stops between the reader and the Back button.
 *
 * Every mutation is the SAME Server Action the directory calls, so the two
 * surfaces cannot drift — and each one re-checks `users: write` on the server
 * regardless of what this page drew.
 */

import { useCallback, useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { ArrowLeft, Ban, Check, CircleCheck, Copy, KeyRound, Trash2, UserCog } from "lucide-react";

import Avatar from "@/components/ui/Avatar";
import { PageHeader, useToast } from "@/components/admin/kit";
import { AgoText, DateText, Part } from "@/components/admin/users/parts";
import { ConfirmDialog, RoleDialog } from "@/components/admin/users/dialogs";
import { userLabel, type UserRow } from "@/lib/admin/users-shared";
import { PROFILE_TABS, type ProfileTab, type UserProfile } from "@/lib/admin/user-profile-shared";
import { computeDownloadProfileStatus } from "@/lib/profile/download-profile-shared";
import {
  assignRole, deleteUser, sendPasswordReset, setUserStatus, type ActionResult,
} from "../../actions";
import { AccessPanel, ActivityPanel, OverviewPanel, TrailPanel } from "./ProfilePanels";
import { DataRow } from "./profile-ui";
import type { AppRole } from "@/lib/types/roles";

type Pending = "suspend" | "reset" | "delete" | null;

export default function UserProfileClient({
  profile,
  tab: initialTab,
  isSelf,
  canManage,
  callerCanAssignAdmin,
  heading,
}: {
  profile: UserProfile;
  tab: ProfileTab;
  isSelf: boolean;
  canManage: boolean;
  callerCanAssignAdmin: boolean;
  heading: string;
}) {
  const t = useTranslations("adminUsers.profile");
  const tUsers = useTranslations("adminUsers");
  const tTable = useTranslations("adminUsers.table");
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();

  const [tab, setTab] = useState<ProfileTab>(initialTab);
  const [busy, setBusy] = useState(false);
  const [pending, setPending] = useState<Pending>(null);
  const [roleOpen, setRoleOpen] = useState(false);
  const [copied, setCopied] = useState(false);

  const { identity } = profile;
  const suspended = identity.status === "disabled" || identity.status === "blocked";
  /* Same verdict the download route enforces — the aside must not say "ready"
     over a refusal. See ProfilePanels.AccessPanel. */
  const downloadStatus = computeDownloadProfileStatus(profile.accessProfile);

  // The dialogs were built for the directory's row type; the profile carries
  // the same person, so it is adapted rather than duplicated.
  const asRow: UserRow = {
    id: identity.id,
    fullName: identity.fullName,
    email: identity.email,
    phone: profile.accessProfile?.phone ?? null,
    avatarUrl: identity.avatarUrl,
    role: identity.role,
    isSuperAdmin: identity.isSuperAdmin,
    status: identity.status,
    createdAt: identity.createdAt,
    lastLoginAt: identity.lastLoginAt,
    emailConfirmed: identity.emailConfirmed,
  };

  const selectTab = useCallback((next: ProfileTab) => {
    setTab(next);
    const url = new URL(window.location.href);
    if (next === "overview") url.searchParams.delete("tab");
    else url.searchParams.set("tab", next);
    window.history.replaceState(null, "", url.toString());
  }, []);

  const copyId = useCallback(async () => {
    try {
      await navigator.clipboard?.writeText(identity.id);
      setCopied(true);
      setTimeout(() => setCopied(false), 1600);
    } catch {
      /* Clipboard blocked — the id is still on screen and selectable. */
    }
  }, [identity.id]);

  async function run(fn: () => Promise<ActionResult>, successMsg: string, after?: () => void) {
    setBusy(true);
    try {
      const r = await fn();
      if (!r.success) toast.error(r.error ?? tUsers("toasts.failed"));
      else {
        toast.success(successMsg);
        if (after) after();
        else startTransition(() => router.refresh());
      }
    } catch (e) {
      toast.error(e instanceof Error ? e.message : tUsers("toasts.failed"));
    } finally {
      setBusy(false);
    }
  }

  async function confirmPending() {
    const kind = pending;
    setPending(null);
    if (kind === "reset") return run(() => sendPasswordReset(identity.id), tUsers("toasts.resetSent"));
    if (kind === "suspend") return run(() => setUserStatus(identity.id, "suspend"), tUsers("toasts.suspended"));
    if (kind === "delete") {
      // The record is about to stop existing — staying on its page would leave
      // the administrator looking at a row the next refresh 404s.
      return run(() => deleteUser(identity.id), tUsers("toasts.deleted"), () =>
        startTransition(() => router.push("/admin/users")),
      );
    }
  }

  /* There is deliberately NO effect syncing `tab` back from `initialTab`.
     A cold load seeds the state from the URL, and every later change goes
     through `selectTab`, which writes the URL with `replaceState`. A
     `router.refresh()` after a mutation re-renders the server component
     against the router's own idea of the URL, which `replaceState` does not
     update — so re-adopting the prop there would silently throw the reader
     back to Overview every time they suspended someone from the Access tab. */

  return (
    <div className="ppl adm-page">
      <PageHeader
        breadcrumb={
          <Link href="/admin/users" className="inline-flex items-center gap-1.5">
            <ArrowLeft size={15} aria-hidden="true" /> {t("backToDirectory")}
          </Link>
        }
        title={
          <span className="ppl-who">
            <Avatar url={identity.avatarUrl} name={identity.fullName} email={identity.email} size={56} />
            <span>{heading}</span>
          </span>
        }
        description={
          <span className="ppl-who-line">
            <span>{tUsers(`roles.${identity.role}`)}</span>
            <span>{tUsers(`status.${identity.status}`)}</span>
            {isSelf && <span>{t("thisIsYou")}</span>}
          </span>
        }
      />

      <div className="adm-tabs" role="tablist" aria-label={t("sections")}>
        {PROFILE_TABS.map((id) => (
          <button
            key={id}
            type="button"
            role="tab"
            id={`profile-tab-${id}`}
            aria-selected={tab === id}
            aria-controls={`profile-panel-${id}`}
            onClick={() => selectTab(id)}
            className="adm-tab"
          >
            {t(`tabs.${id}`)}
          </button>
        ))}
      </div>

      <div className="ppl-record">
        <div role="tabpanel" id={`profile-panel-${tab}`} aria-labelledby={`profile-tab-${tab}`} tabIndex={-1} className="min-w-0">
          {tab === "overview" && <OverviewPanel profile={profile} />}
          {tab === "access" && <AccessPanel profile={profile} />}
          {tab === "activity" && <ActivityPanel profile={profile} />}
          {tab === "trail" && <TrailPanel profile={profile} />}
        </div>

        <aside>
          <Part title={tUsers("drawer.account")}>
            <dl className="ppl-facts">
              <DataRow
                label={tUsers("drawer.email")}
                value={identity.email ? <a href={`mailto:${identity.email}`} className="hover:underline">{identity.email}</a> : null}
              />
              <DataRow
                label={t("emailStatus")}
                value={
                  <span className={`adm-word ${identity.emailConfirmed ? "adm-word--ok" : "adm-word--wait"}`}>
                    {identity.emailConfirmed ? t("emailConfirmed") : t("emailUnconfirmed")}
                  </span>
                }
              />
              <DataRow label={tUsers("drawer.phone")} value={profile.accessProfile?.phone} />
              <DataRow label={tTable("joined")} value={<DateText iso={identity.createdAt} />} />
              <DataRow label={tTable("lastLogin")} value={<AgoText iso={identity.lastLoginAt} />} />
              <DataRow
                label={t("accountId")}
                value={
                  <span className="ppl-between">
                    <span className="ppl-code">{identity.id}</span>
                    <button type="button" onClick={copyId} className="adm-act" aria-label={t("copyId")} title={t("copyId")}>
                      {copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}
                    </button>
                  </span>
                }
              />
            </dl>
            <span role="status" aria-live="polite" className="sr-only">{copied ? t("copied") : ""}</span>
          </Part>

          {/* The one thing a librarian looks a reader up for. It leads into the
              tab rather than repeating it. */}
          <Part title={t("accessReadiness")}>
            <div>
              {profile.accessProfileState === "unavailable"
                ? t("sectionUnavailable")
                : downloadStatus.complete
                  ? t("readyForRestricted")
                  : t("notReadyForRestricted", { count: downloadStatus.missingFields.length })}
            </div>
            <button type="button" onClick={() => selectTab("access")} className="adm-link">
              {t("viewAccessProfile")}
            </button>
          </Part>

          {/* Present only when the server would allow them. */}
          {canManage && (
            <Part title={t("manageAccount")}>
              <div className="ppl-stack">
                <button type="button" className="adm-link" disabled={busy} onClick={() => setRoleOpen(true)}>
                  <UserCog aria-hidden="true" /> {tUsers("drawer.assignRole")}
                </button>
                <button type="button" className="adm-link" disabled={busy} onClick={() => setPending("reset")}>
                  <KeyRound aria-hidden="true" /> {tUsers("drawer.resetPassword")}
                </button>
                {suspended ? (
                  <button
                    type="button"
                    className="adm-link"
                    disabled={busy}
                    onClick={() => run(() => setUserStatus(identity.id, "activate"), tUsers("toasts.reactivated"))}
                  >
                    <CircleCheck aria-hidden="true" /> {tUsers("drawer.reactivate")}
                  </button>
                ) : (
                  <button type="button" className="adm-link" disabled={busy} onClick={() => setPending("suspend")}>
                    <Ban aria-hidden="true" /> {tUsers("drawer.suspend")}
                  </button>
                )}
              </div>
              {/* Deleting cannot be undone, so it stands apart with its warning. */}
              <div className="ppl-sub pt-4">{t("deleteWarning")}</div>
              <button type="button" disabled={busy} onClick={() => setPending("delete")} className="adm-link ppl-danger">
                <Trash2 aria-hidden="true" /> {tUsers("drawer.deleteUser")}
              </button>
            </Part>
          )}
        </aside>
      </div>

      {roleOpen && (
        <RoleDialog
          user={asRow}
          canAssignAdmin={callerCanAssignAdmin}
          busy={busy}
          onCancel={() => setRoleOpen(false)}
          onConfirm={async (role: AppRole) => {
            setRoleOpen(false);
            await run(() => assignRole(identity.id, role), tUsers("toasts.roleUpdated"));
          }}
        />
      )}

      {pending && (
        <ConfirmDialog
          busy={busy}
          danger={pending === "delete"}
          title={
            pending === "reset" ? tUsers("confirm.resetTitle")
            : pending === "suspend" ? tUsers("confirm.suspendTitle")
            : tUsers("confirm.deleteTitle")
          }
          body={
            pending === "reset" ? tUsers("confirm.resetBody", { email: identity.email })
            : pending === "suspend" ? tUsers("confirm.suspendBody")
            : tUsers("confirm.deleteBody", { name: userLabel(identity) })
          }
          confirmLabel={
            pending === "reset" ? tUsers("confirm.sendEmail")
            : pending === "suspend" ? tUsers("confirm.suspend")
            : tUsers("confirm.delete")
          }
          onCancel={() => setPending(null)}
          onConfirm={confirmPending}
        />
      )}
    </div>
  );
}
