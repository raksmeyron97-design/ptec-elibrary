import type { ReactNode } from "react";
import { getTranslations, getLocale } from "next-intl/server";
import type { DashboardView } from "@/lib/admin/dashboard-shared";
import { EBOOKS_UPLOAD_PATH } from "@/lib/admin/ebooks-url";
import AddMenu, { type AddItemKey } from "./AddMenu";
import { dateTimeFormat } from "./formatters";

const ADD_HREF: Record<AddItemKey, string> = {
  addThesis: "/admin/theses/create",
  addPublication: "/admin/publications/new",
  createPost: "/admin/posts/new",
};

export type QuickActionKey = "addBook" | AddItemKey;

/**
 * The navy band: the page's name, today's date and one line of live status on
 * the left; the period, the filters and "Add book" on the right.
 *
 * `status` is streamed in by the caller inside its own Suspense boundary, so
 * a slow or failing health probe never delays the rest of the page.
 */
export default async function DashboardHeader({
  view,
  actions,
  status,
  tools,
}: {
  view: DashboardView;
  /** What the viewer may add; nothing else is offered. */
  actions: QuickActionKey[];
  status?: ReactNode;
  tools: ReactNode;
}) {
  const [t, tTabs, locale] = await Promise.all([
    getTranslations("adminDashboard.header"),
    getTranslations("adminDashboard.tabs"),
    getLocale(),
  ]);
  const today = dateTimeFormat(locale, {
    weekday: "long",
    day: "numeric",
    month: "long",
    year: "numeric",
  }).format(new Date());

  return (
    <header className="adm-head dash-band">
      <div>
        <h1>
          {t.rich("title", { em: (chunks) => <em>{chunks}</em> })}
          {/* The heading also names the view for anyone who lands on it by
              heading navigation; sighted readers get it from the active tab. */}
          <span className="sr-only"> · {tTabs(view)}</span>
        </h1>
        <div className="dash-facts">
          <span>{today}</span>
          {status}
        </div>
      </div>
      <div className="dash-tools">
        {tools}
        <AddMenu
          primary={actions.includes("addBook") ? { label: t("actions.addBook"), href: EBOOKS_UPLOAD_PATH } : null}
          label={t("create")}
          items={actions
            .filter((key) => key !== "addBook")
            .map((key) => ({ key, label: t(`actions.${key}`), href: ADD_HREF[key] }))}
        />
      </div>
    </header>
  );
}
