import Link from "next/link";

export type QueueTab = {
  key: string;
  href: string;
  label: string;
  todo: string;
  done: string;
  /** 0 to 1: how much of the queue is finished. */
  share: number;
};

/** The two language queues, each with how far it has come. */
export default function QueueTabs({ label, active, tabs }: { label: string; active: string; tabs: QueueTab[] }) {
  return (
    <nav className="cat-queues" aria-label={label}>
      {tabs.map((tab) => (
        <Link key={tab.key} href={tab.href} scroll={false} aria-current={tab.key === active ? "page" : undefined}>
          <strong>{tab.label}</strong>
          <span>
            <span>{tab.todo}</span>
            <span>{tab.done}</span>
          </span>
          <i aria-hidden="true">
            <i style={{ transform: `scaleX(${Math.min(1, Math.max(0, tab.share))})` }} />
          </i>
        </Link>
      ))}
    </nav>
  );
}
