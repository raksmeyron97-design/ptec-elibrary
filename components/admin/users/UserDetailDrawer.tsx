"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { X, KeyRound, UserCog, Ban, CircleCheck, Trash2 } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import { fetchUserDetail } from "@/app/(admin)/admin/(protected)/users/actions";
import type { UserDetail } from "@/lib/admin/users";
import { userLabel, type UserRow } from "@/lib/admin/users-shared";
import { BTN_PRIMARY } from "@/components/admin/kit/form/styles";
import { AgoText, DateText } from "@/components/admin/users/parts";
import { RoleBadge, StatusBadge } from "@/components/admin/users/badges";
import type { UserActionIntent } from "@/components/admin/users/UserActionsMenu";

export default function UserDetailDrawer({
  user,
  canManage,
  onClose,
  onIntent,
}: {
  user: UserRow;
  canManage: boolean;
  onClose: () => void;
  onIntent: (intent: UserActionIntent) => void;
}) {
  const t = useTranslations("adminUsers.drawer");
  const tTable = useTranslations("adminUsers.table");
  const tProfile = useTranslations("adminUsers.profile");
  const [detail, setDetail] = useState<UserDetail | null>(null);
  const [loading, setLoading] = useState(true);
  const panelRef = useRef<HTMLDivElement>(null);

  const onCloseRef = useRef(onClose);
  useEffect(() => { onCloseRef.current = onClose; });

  useEffect(() => {
    const previouslyFocused = document.activeElement as HTMLElement | null;
    document.body.style.overflow = "hidden";
    panelRef.current?.focus();
    const onKey = (e: KeyboardEvent) => {
      // A question asked from this panel is on top of it and has the keyboard.
      if (document.querySelector(".adm-dialog")) return;
      if (e.key === "Escape") { onCloseRef.current(); return; }
      if (e.key !== "Tab") return;
      // Keep Tab inside the dialog, and cycle at both ends.
      const focusables = panelRef.current?.querySelectorAll<HTMLElement>(
        'a[href], button:not([disabled]), input, select, textarea, [tabindex]:not([tabindex="-1"])',
      );
      if (!focusables || focusables.length === 0) return;
      const first = focusables[0];
      const last = focusables[focusables.length - 1];
      if (e.shiftKey && document.activeElement === first) { e.preventDefault(); last.focus(); }
      else if (!e.shiftKey && document.activeElement === last) { e.preventDefault(); first.focus(); }
    };
    document.addEventListener("keydown", onKey);
    return () => {
      document.body.style.overflow = "";
      document.removeEventListener("keydown", onKey);
      previouslyFocused?.focus?.();
    };
  }, []);

  // Remounted per user (key={user.id} at the call site), so `loading` starts
  // true and this effect only resolves the fetch — no setState in effect body.
  useEffect(() => {
    let alive = true;
    fetchUserDetail(user.id)
      .then((d) => { if (alive) setDetail(d); })
      .catch(() => { if (alive) setDetail(null); })
      .finally(() => { if (alive) setLoading(false); });
    return () => { alive = false; };
  }, [user.id]);

  const suspended = user.status === "disabled" || user.status === "blocked";

  return (
    <div className="ppl-side" role="dialog" aria-modal="true" aria-label={t("detailsFor", { name: userLabel(user) })}>
      <div className="ppl-side-dim" onClick={onClose} aria-hidden="true" />
      <div ref={panelRef} tabIndex={-1} className="ppl-side-panel">
        <div className="ppl-side-head">
          <Avatar url={user.avatarUrl ?? null} name={user.fullName} email={user.email} size={52} />
          <div>
            <h2 className="ppl-h">{user.fullName ?? tTable("noName")}</h2>
            <div className="ppl-who-line">
              <RoleBadge role={user.role} />
              <StatusBadge status={user.status} />
            </div>
          </div>
          <button type="button" onClick={onClose} aria-label={t("closeDetails")} className="adm-act">
            <X aria-hidden="true" />
          </button>
        </div>

        <div className="ppl-side-body">
          <section className="ppl-part">
            <h3 className="ppl-h">{t("account")}</h3>
            <dl className="ppl-facts">
              <Row label={t("email")}>{user.email || "—"}</Row>
              <Row label={t("phone")}>{user.phone ?? "—"}</Row>
              <Row label={tTable("joined")}><DateText iso={user.createdAt} /></Row>
              <Row label={tTable("lastLogin")}><AgoText iso={user.lastLoginAt} /></Row>
            </dl>
          </section>

          <section className="ppl-part">
            <h3 className="ppl-h">{t("recentActivity")}</h3>
            {loading ? (
              <div className="ppl-wait" aria-hidden="true">
                <i className="skeleton" />
                <i className="skeleton" />
              </div>
            ) : (
              <>
                <div className="ppl-who-line ppl-quiet">
                  <span>{t("downloads", { count: detail?.downloadCount ?? 0 })}</span>
                  <span>{t("reviews", { count: detail?.reviewCount ?? 0 })}</span>
                </div>
                {detail?.recentActivity && detail.recentActivity.length > 0 ? (
                  <ul className="ppl-rows">
                    {detail.recentActivity.map((a, i) => (
                      <li key={i}>
                        <div>{a.label}</div>
                        <div className="adm-meta"><AgoText iso={a.at} /></div>
                      </li>
                    ))}
                  </ul>
                ) : (
                  <div className="ppl-quiet">{t("noActivity")}</div>
                )}
              </>
            )}
          </section>

          {/* Absent, not greyed, when this viewer may not act on this account. */}
          {canManage && (
            <section className="ppl-part">
              <h3 className="ppl-h">{tProfile("manageAccount")}</h3>
              <div className="ppl-stack">
                <button type="button" className="adm-link" onClick={() => onIntent("assignRole")}>
                  <UserCog aria-hidden="true" /> {t("assignRole")}
                </button>
                <button type="button" className="adm-link" onClick={() => onIntent("resetPassword")}>
                  <KeyRound aria-hidden="true" /> {t("resetPassword")}
                </button>
                {suspended ? (
                  <button type="button" className="adm-link" onClick={() => onIntent("activate")}>
                    <CircleCheck aria-hidden="true" /> {t("reactivate")}
                  </button>
                ) : (
                  <button type="button" className="adm-link" onClick={() => onIntent("suspend")}>
                    <Ban aria-hidden="true" /> {t("suspend")}
                  </button>
                )}
                <button type="button" className="adm-link ppl-danger" onClick={() => onIntent("delete")}>
                  <Trash2 aria-hidden="true" /> {t("deleteUser")}
                </button>
              </div>
            </section>
          )}
        </div>

        {/* The panel says who this is; everything else is on the full page. */}
        <div className="ppl-side-foot">
          <Link href={`/admin/users/${user.id}`} className={`${BTN_PRIMARY} w-full`}>
            {tProfile("viewProfile")}
          </Link>
        </div>
      </div>
    </div>
  );
}

function Row({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div>
      <dt>{label}</dt>
      <dd>{children}</dd>
    </div>
  );
}
