"use client";

import { useState, useEffect, useTransition } from "react";
import { Bell, CheckCheck, BookOpen, UserPlus, GraduationCap, Megaphone, Loader2 } from "lucide-react";
import { getNotifications, getUnreadCount, markAsRead, markAllAsRead } from "@/app/actions/notifications";
import type { Notification } from "@/app/actions/notifications";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import TopbarMenu from "@/components/admin/shell/TopbarMenu";

const TYPE_ICON = {
  new_user: UserPlus,
  new_book: BookOpen,
  new_report: GraduationCap,
  announcement: Megaphone,
} as const;

type BellT = (key: string, values?: Record<string, string | number>) => string;

function timeAgo(dateStr: string, t: BellT): string {
  const diff = Date.now() - new Date(dateStr).getTime();
  const mins = Math.floor(diff / 60_000);
  if (mins < 1) return t("justNow");
  if (mins < 60) return t("minutesAgo", { count: mins });
  const hrs = Math.floor(mins / 60);
  if (hrs < 24) return t("hoursAgo", { count: hrs });
  return t("daysAgo", { count: Math.floor(hrs / 24) });
}

/** The bell and its panel. The top bar owns `open`, so that opening another
 *  menu closes this one. */
export default function NotificationBell({
  open,
  onOpenChange,
}: {
  open: boolean;
  onOpenChange: (open: boolean) => void;
}) {
  const router = useRouter();
  const t = useTranslations("adminShell.bell");
  const locale = useLocale();
  const [unreadCount, setUnreadCount] = useState(0);
  const [notifications, setNotifications] = useState<Notification[]>([]);
  const [loading, setLoading] = useState(false);
  const [, startTransition] = useTransition();

  // Poll unread count every 60 s
  useEffect(() => {
    let cancelled = false;
    const poll = async () => {
      const count = await getUnreadCount();
      if (!cancelled) setUnreadCount(count);
    };
    poll();
    const id = setInterval(poll, 60_000);
    return () => { cancelled = true; clearInterval(id); };
  }, []);

  // Fetch full list when panel opens
  useEffect(() => {
    if (!open) return;
    setLoading(true);
    getNotifications().then(({ data }) => {
      setNotifications(data);
      setLoading(false);
    });
  }, [open]);

  function handleMarkAll() {
    startTransition(async () => {
      await markAllAsRead();
      setNotifications(prev => prev.map(n => ({ ...n, is_read: true })));
      setUnreadCount(0);
    });
  }

  function handleClick(n: Notification) {
    if (!n.is_read) {
      startTransition(async () => {
        await markAsRead(n.id);
        setNotifications(prev => prev.map(x => x.id === n.id ? { ...x, is_read: true } : x));
        setUnreadCount(prev => Math.max(0, prev - 1));
      });
    }
    if (n.link) { router.push(n.link); onOpenChange(false); }
  }

  return (
    <TopbarMenu
      open={open}
      onOpenChange={onOpenChange}
      label={unreadCount > 0 ? t("unreadLabel", { count: unreadCount }) : t("label")}
      panelLabel={t("label")}
      buttonClassName="adm-icobtn"
      panelClassName="adm-pop--bell"
      button={
        <>
          <Bell aria-hidden="true" />
          {unreadCount > 0 && (
            <span className="adm-bell-count" aria-hidden="true">
              {unreadCount > 99 ? "99+" : unreadCount}
            </span>
          )}
        </>
      }
    >
      <div className="adm-pop-head">
        <h2 className="adm-pop-title flex-1">{t("label")}</h2>
        {unreadCount > 0 && (
          <button type="button" onClick={handleMarkAll} className="adm-textbtn focus-field">
            <CheckCheck aria-hidden="true" />
            {t("markAllRead")}
          </button>
        )}
      </div>

      <div className="adm-notes">
        {loading ? (
          <div className="flex justify-center py-14">
            <Loader2 className="h-5 w-5 animate-spin text-brand motion-reduce:animate-none" aria-hidden="true" />
          </div>
        ) : notifications.length === 0 ? (
          <div className="px-5 py-12 text-center">
            <div className="adm-pop-title">{t("caughtUp")}</div>
            <div className="adm-pop-note">{t("empty")}</div>
          </div>
        ) : (
          <ul>
            {notifications.map((n) => {
              const Icon = TYPE_ICON[n.type] ?? Megaphone;
              const title = locale === "km" && n.title_km ? n.title_km : n.title_en;
              const body = locale === "km" && n.body_km ? n.body_km : n.body_en;
              return (
                <li key={n.id}>
                  <button type="button" onClick={() => handleClick(n)} className="adm-note focus-field">
                    <Icon className="adm-row-ico mt-0.5" aria-hidden="true" />
                    <span className="min-w-0 flex-1">
                      <span className="adm-note-title" data-unread={!n.is_read || undefined}>
                        {title}
                      </span>
                      {body && <span className="adm-note-body line-clamp-2">{body}</span>}
                      <span className="adm-pop-note block">{timeAgo(n.created_at, t)}</span>
                    </span>
                    {!n.is_read && <span className="adm-note-dot" aria-hidden="true" />}
                  </button>
                </li>
              );
            })}
          </ul>
        )}
      </div>

      {notifications.length > 0 && (
        <button
          type="button"
          onClick={() => {
            router.push("/admin/logs");
            onOpenChange(false);
          }}
          className="adm-pop-more focus-field"
        >
          {t("viewLogs")}
        </button>
      )}
    </TopbarMenu>
  );
}
