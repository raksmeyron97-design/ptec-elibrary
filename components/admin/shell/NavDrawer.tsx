"use client";

import { useEffect } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ExternalLink, X } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import AdminLanguageSwitcher from "@/components/admin/AdminLanguageSwitcher";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import BrandMark from "./BrandMark";
import SignOutButton from "./SignOutButton";
import { usePresence } from "./usePresence";
import type { ShellAccount } from "./types";

/** The phone and tablet menu: the sidebar's list, plus account and language. */
export default function NavDrawer({
  open,
  onClose,
  account,
  publicSiteUrl,
  children,
}: {
  open: boolean;
  onClose: () => void;
  account: ShellAccount;
  publicSiteUrl: string;
  /** The navigation list. */
  children: React.ReactNode;
}) {
  const t = useTranslations("adminShell.nav");
  const tTopbar = useTranslations("adminShell.topbar");
  const { mounted, state } = usePresence(open, 240);
  const trapRef = useFocusTrap<HTMLDivElement>(open);

  useEffect(() => {
    if (!open) return;
    function onKeyDown(e: KeyboardEvent) {
      if (e.key === "Escape") onClose();
    }
    document.addEventListener("keydown", onKeyDown);
    return () => document.removeEventListener("keydown", onKeyDown);
  }, [open, onClose]);

  if (!mounted) return null;

  return (
    <div className="adm-drawer" data-state={state} inert={!open}>
      <div className="adm-drawer-dim" onClick={onClose} />
      <div ref={trapRef} role="dialog" aria-modal="true" aria-label={t("ariaNavigation")} className="adm-drawer-panel">
        <div className="adm-drawer-head">
          <BrandMark />
          <button type="button" onClick={onClose} aria-label={t("closeMenu")} className="adm-icobtn focus-field">
            <X aria-hidden="true" />
          </button>
        </div>

        {children}

        <div className="adm-drawer-foot">
          <div className="flex items-center gap-3 pb-2">
            <Link href="/admin/profile" onClick={onClose} className="adm-drawer-me focus-field">
              <Avatar url={account.avatarUrl} name={account.fullName} email={account.email ?? "admin"} size={36} />
              <span className="min-w-0">
                <span className="adm-pop-title block">
                  {account.fullName ?? account.email?.split("@")[0] ?? "Admin"}
                </span>
                <span className="adm-pop-note block">{tTopbar("myProfile")}</span>
              </span>
            </Link>
            <AdminLanguageSwitcher />
          </div>
          <a href={publicSiteUrl} target="_blank" rel="noopener noreferrer" className="adm-row focus-field">
            <ExternalLink className="adm-row-ico" aria-hidden="true" />
            <span className="adm-row-name">{t("viewPublicSite")}</span>
          </a>
          <SignOutButton label={t("signOut")} className="adm-row" />
        </div>
      </div>
    </div>
  );
}
