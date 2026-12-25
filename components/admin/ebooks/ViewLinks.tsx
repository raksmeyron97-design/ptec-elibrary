import Link from "next/link";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import RevealCurrent from "@/components/admin/ebooks/RevealCurrent";

export type ViewLink = {
  key: string;
  label: string;
  count: number;
  href: string;
  active: boolean;
  /** Work waiting for someone: its count is brown while there is any. */
  waiting?: boolean;
  /** Stands apart at the end of the row. */
  apart?: boolean;
};

/**
 * The row of text links under the section tabs: the queues of the collection,
 * the duplicate groups by confidence, the states of a retired URL. Each is a
 * plain link, so a view survives a refresh and can be sent to a colleague.
 */
export default function ViewLinks({ label, links, locale }: { label: string; links: ViewLink[]; locale: string }) {
  const nf = numberFormat(locale);
  return (
    <nav aria-label={label} className="ebk-views">
      <ul>
        {links.map((link) => (
          <li key={link.key} className={link.apart ? "ebk-view--apart" : undefined}>
            <Link href={link.href} scroll={false} className="ebk-view" aria-current={link.active ? "true" : undefined}>
              {link.label}
              <span className={link.waiting && link.count > 0 ? "ebk-view-wait" : undefined}>{nf.format(link.count)}</span>
            </Link>
          </li>
        ))}
      </ul>
      <RevealCurrent />
    </nav>
  );
}
