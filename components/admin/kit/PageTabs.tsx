import Link from "next/link";

export type PageTab = {
  key: string;
  label: string;
  count?: number;
  /** The view has its own address: the tab is a link. */
  href?: string;
};

/**
 * The tabs under a page's band, each with how many records it holds. Place it
 * directly after <PageHeader>. Tabs with an `href` are links; the rest call
 * `onSelect` and are toggle buttons, because they filter the page in place.
 */
export default function PageTabs({
  tabs,
  active,
  label,
  onSelect,
  format = String,
}: {
  tabs: PageTab[];
  active: string;
  /** What the group is, for screen readers. */
  label: string;
  onSelect?: (key: string) => void;
  format?: (count: number) => string;
}) {
  const items = tabs.map((tab) => {
    const body = (
      <>
        {tab.label}
        {tab.count !== undefined && <span>{format(tab.count)}</span>}
      </>
    );
    return tab.href ? (
      <Link
        key={tab.key}
        href={tab.href}
        scroll={false}
        className="adm-tab"
        aria-current={tab.key === active ? "page" : undefined}
      >
        {body}
      </Link>
    ) : (
      <button
        key={tab.key}
        type="button"
        className="adm-tab"
        aria-pressed={tab.key === active}
        onClick={() => onSelect?.(tab.key)}
      >
        {body}
      </button>
    );
  });
  return tabs.some((tab) => tab.href) ? (
    <nav className="adm-tabs" aria-label={label}>
      {items}
    </nav>
  ) : (
    <div className="adm-tabs" role="group" aria-label={label}>
      {items}
    </div>
  );
}
