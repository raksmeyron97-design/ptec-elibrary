"use client";

import { useTranslations } from "next-intl";

import type { PublicationReviewItem } from "@/lib/publications/review";
import { PANEL_IN, useHasMoved } from "../../../journals/_components/motion";

export const ARTICLE_TABS = ["details", "text", "media", "files"] as const;
export type ArticleTab = (typeof ARTICLE_TABS)[number];

/** The tab that holds what a check is about. */
export function tabOf(item: Pick<PublicationReviewItem, "step" | "field">): ArticleTab {
  if (item.step === "files") return "files";
  return item.step === "content" && item.field !== "keywords" ? "text" : "details";
}

/** The four parts of the article. Arrow keys move between them; every panel stays mounted. */
export function ArticleTabs({ active, onChange }: { active: ArticleTab; onChange: (tab: ArticleTab) => void }) {
  const t = useTranslations("adminArticles.form");
  const go = (tab: ArticleTab) => {
    onChange(tab);
    document.getElementById(`pub-tab-${tab}`)?.focus();
  };
  return (
    <div role="tablist" aria-label={t("tabsLabel")} className="flex flex-wrap gap-x-7 border-b border-divider">
      {ARTICLE_TABS.map((tab, i) => (
        <button
          key={tab}
          type="button"
          role="tab"
          id={`pub-tab-${tab}`}
          aria-selected={tab === active}
          aria-controls={`pub-panel-${tab}`}
          tabIndex={tab === active ? 0 : -1}
          onClick={() => onChange(tab)}
          onKeyDown={(e) => {
            const last = ARTICLE_TABS.length - 1;
            const to =
              e.key === "ArrowRight" ? (i === last ? 0 : i + 1)
              : e.key === "ArrowLeft" ? (i === 0 ? last : i - 1)
              : e.key === "Home" ? 0
              : e.key === "End" ? last
              : null;
            if (to === null) return;
            e.preventDefault();
            go(ARTICLE_TABS[to]);
          }}
          className={`focus-field relative -mb-px inline-flex min-h-12 cursor-pointer items-center text-left after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 text-sm font-semibold transition-colors sm:min-h-11 ${
            tab === active ? "text-admin-accent-text after:bg-admin-accent" : "text-text-body hover:text-text-heading"
          }`}
        >
          {t(`tab.${tab}`)}
        </button>
      ))}
    </div>
  );
}

export function TabPanel({ tab, active, children }: { tab: ArticleTab; active: ArticleTab; children: React.ReactNode }) {
  const moved = useHasMoved(active);
  return (
    <div
      id={`pub-panel-${tab}`}
      role="tabpanel"
      aria-labelledby={`pub-tab-${tab}`}
      tabIndex={-1}
      hidden={tab !== active}
      className={`divide-y divide-divider outline-none ${moved && tab === active ? PANEL_IN : ""}`}
    >
      {children}
    </div>
  );
}
