import Link from "next/link";
import { ArrowLeft } from "lucide-react";
import { hasKhmer } from "@/lib/i18n/script";
import { MUTED, PAGE_TITLE } from "./styles";

/** A status as a dot and a word: filled when readers can see the record, hollow when they cannot. */
export function StatusDot({ on, label }: { on: boolean; label: string }) {
  return (
    <span className={`inline-flex items-center gap-2 whitespace-nowrap text-sm font-medium ${on ? "text-success-text" : "text-text-muted"}`}>
      <span className={`h-2 w-2 shrink-0 rounded-full ${on ? "bg-success" : "border-2 border-text-muted"}`} aria-hidden="true" />
      {label}
    </span>
  );
}

export function BackLink({ label, href = "/admin/journals" }: { label: string; href?: string }) {
  return (
    <Link
      href={href}
      className="focus-field inline-flex min-h-11 items-center gap-1.5 rounded-lg text-sm font-medium text-text-muted transition-colors hover:text-admin-accent-text"
    >
      <ArrowLeft className="h-4 w-4" aria-hidden="true" />
      {label}
    </Link>
  );
}

/** The page's one heading, a line under it, and its actions on the right. */
export function JournalPageHeader({
  back,
  backHref,
  title,
  description,
  actions,
}: {
  back?: string;
  backHref?: string;
  title: string;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <header>
      {back && <BackLink label={back} href={backHref} />}
      <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3">
        <div className={`min-w-0 max-w-3xl flex-1 basis-0 ${back ? "max-sm:basis-full" : "max-sm:min-w-[180px]"}`}>
          <h1 lang={hasKhmer(title) ? "km" : undefined} className={`${PAGE_TITLE} text-text-heading`}>{title}</h1>
          {description && <p className={`mt-1 ${MUTED}`}>{description}</p>}
        </div>
        {actions && <div className="flex shrink-0 flex-wrap items-center gap-x-5 gap-y-2">{actions}</div>}
      </div>
    </header>
  );
}

/** Text tabs that are links, so each tab is an address of its own. */
export function LinkTabs({
  label,
  tabs,
}: {
  label: string;
  tabs: { href: string; label: string; count?: number; current: boolean }[];
}) {
  return (
    <nav aria-label={label} className="flex flex-wrap gap-x-7 border-b border-divider">
      {tabs.map((tab) => (
        <Link
          key={tab.href}
          href={tab.href}
          aria-current={tab.current ? "page" : undefined}
          className={`focus-field relative -mb-px inline-flex min-h-12 items-center gap-1.5 after:absolute after:inset-x-0 after:bottom-0 after:h-0.5 text-sm font-semibold transition-colors sm:min-h-11 ${
            tab.current ? "text-admin-accent-text after:bg-admin-accent" : "text-text-body hover:text-text-heading"
          }`}
        >
          {tab.label}
          {tab.count !== undefined && <span className="font-normal tabular-nums">{tab.count}</span>}
        </Link>
      ))}
    </nav>
  );
}
