"use client";

import { useCallback, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { ChevronDown, ChevronRight, ExternalLink, Menu, PanelLeft, Plus, Search, UserCircle } from "lucide-react";
import Avatar from "@/components/ui/Avatar";
import AdminLanguageSwitcher from "@/components/admin/AdminLanguageSwitcher";
import NotificationBell from "@/components/admin/NotificationBell";
import BrandMark from "./BrandMark";
import SignOutButton from "./SignOutButton";
import TopbarMenu from "./TopbarMenu";
import type { CreateItem, Crumb, ShellAccount } from "./types";

type Panel = "create" | "bell" | "account";

/**
 * One bar for every width. On a phone it carries the menu button, the logo,
 * search and notifications; the language switch and the account move into the
 * drawer. There is one element, not a phone copy and a desktop copy, so the
 * notification bell polls once.
 */
export default function Topbar({
  crumbs,
  createItems,
  account,
  publicSiteUrl,
  rail,
  onToggleRail,
  drawerOpen,
  onOpenDrawer,
  onOpenSearch,
}: {
  crumbs: Crumb[];
  createItems: CreateItem[];
  account: ShellAccount;
  publicSiteUrl: string;
  rail: boolean;
  onToggleRail: () => void;
  drawerOpen: boolean;
  onOpenDrawer: () => void;
  onOpenSearch: () => void;
}) {
  const t = useTranslations("adminShell.topbar");
  const tNav = useTranslations("adminShell.nav");
  const [panel, setPanel] = useState<Panel | null>(null);
  const change = useCallback(
    (which: Panel) => (open: boolean) => setPanel((now) => (open ? which : now === which ? null : now)),
    [],
  );
  const close = () => setPanel(null);
  const name = account.fullName ?? account.email?.split("@")[0] ?? "Admin";
  const railLabel = tNav(rail ? "expandSidebar" : "collapseSidebar");

  return (
    <header className="adm-topbar">
      <button
        type="button"
        onClick={onOpenDrawer}
        aria-label={tNav("openMenu")}
        aria-expanded={drawerOpen}
        className="adm-icobtn adm-phone-only focus-field"
      >
        <Menu aria-hidden="true" />
      </button>
      <button
        type="button"
        onClick={onToggleRail}
        aria-label={railLabel}
        title={railLabel}
        className="adm-icobtn adm-desk-only focus-field"
      >
        <PanelLeft aria-hidden="true" />
      </button>

      <div className="adm-phone-only min-w-0 flex-1">
        <BrandMark />
      </div>
      <nav aria-label={t("breadcrumb")} className="adm-crumbs adm-desk-only">
        <ol>
          {crumbs.map((crumb, i) => (
            <li key={`${i}-${crumb.label}`}>
              {i > 0 && <ChevronRight aria-hidden="true" />}
              {crumb.href ? (
                <Link href={crumb.href} className="focus-field">
                  {crumb.label}
                </Link>
              ) : (
                <span aria-current={i === crumbs.length - 1 ? "page" : undefined}>{crumb.label}</span>
              )}
            </li>
          ))}
        </ol>
      </nav>

      {/* One search surface: the ⌘K palette (actions, pages and e-books). */}
      <button
        type="button"
        onClick={onOpenSearch}
        aria-haspopup="dialog"
        aria-keyshortcuts="Meta+K Control+K"
        aria-label={t("search")}
        className="adm-search focus-field"
      >
        <Search aria-hidden="true" />
        <span>{t("search")}</span>
        <kbd>⌘K</kbd>
      </button>

      {createItems.length > 0 && (
        <div className="adm-desk-only">
          <TopbarMenu
            open={panel === "create"}
            onOpenChange={change("create")}
            label={t("create")}
            buttonClassName="adm-create"
            button={
              <>
                <Plus aria-hidden="true" />
                <span>{t("create")}</span>
              </>
            }
          >
            <ul className="adm-pop-list">
              {createItems.map((item) => {
                const Icon = item.icon;
                return (
                  <li key={item.key}>
                    <Link href={item.href} onClick={close} className="adm-pop-row focus-field">
                      <Icon className="adm-row-ico" />
                      <span>{item.label}</span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </TopbarMenu>
        </div>
      )}

      <div className="adm-desk-only">
        <AdminLanguageSwitcher />
      </div>

      <NotificationBell open={panel === "bell"} onOpenChange={change("bell")} />

      <div className="adm-desk-only">
        <TopbarMenu
          open={panel === "account"}
          onOpenChange={change("account")}
          label={t("openProfileMenu")}
          buttonClassName="adm-account"
          button={
            <>
              <Avatar url={account.avatarUrl} name={account.fullName} email={account.email ?? "admin"} size={36} />
              <ChevronDown aria-hidden="true" />
            </>
          }
        >
          <div className="adm-pop-head">
            <Avatar url={account.avatarUrl} name={account.fullName} email={account.email ?? "admin"} size={40} />
            <div className="min-w-0">
              <div className="adm-pop-title">{name}</div>
              {account.email && <div className="adm-pop-note">{account.email}</div>}
              <div className="adm-pop-note">{account.roleLabel}</div>
            </div>
          </div>
          <ul className="adm-pop-list">
            <li>
              <Link href="/admin/profile" onClick={close} className="adm-pop-row focus-field">
                <UserCircle className="adm-row-ico" aria-hidden="true" />
                <span>{t("myProfile")}</span>
              </Link>
            </li>
            <li>
              <a href={publicSiteUrl} target="_blank" rel="noopener noreferrer" className="adm-pop-row focus-field">
                <ExternalLink className="adm-row-ico" aria-hidden="true" />
                <span>{tNav("viewPublicSite")}</span>
              </a>
            </li>
            <li className="adm-pop-apart">
              <SignOutButton label={tNav("signOut")} className="adm-pop-row" />
            </li>
          </ul>
        </TopbarMenu>
      </div>
    </header>
  );
}
