import type { ReactNode } from "react";
import Link from "next/link";
import { ChevronDown, CircleCheck, TriangleAlert } from "lucide-react";

/** The parts the Insights, Storage and System Settings pages are built from.
 *  Styles: app/admin-insights.css. Server and client safe. */

export type Figure = { key: string; number: ReactNode; label: string; note?: ReactNode; tone?: "bad" };

/** The row of numbers under a page's band. */
export function Figures({ items, label }: { items: Figure[]; label?: string }) {
  return (
    <dl className="ains-figures" style={{ "--ains-n": items.length } as React.CSSProperties} aria-label={label}>
      {items.map((item) => (
        <div key={item.key}>
          <dt>{item.label}</dt>
          <dd className="ains-number">{item.number}</dd>
          <dd className="ains-figure-note" data-tone={item.tone}>
            {item.note}
          </dd>
        </div>
      ))}
    </dl>
  );
}

export type Bar = {
  key: string;
  name: string;
  /** Said in grey after the name: how many, or what the band means. */
  detail?: string;
  value: string;
  /** Length of the bar, 0 to 100. */
  percent: number;
  color?: string;
  href?: string;
};

/** Parts of a whole. Every number is text, so the bar only helps the eye. */
export function BarList({ items }: { items: Bar[] }) {
  return (
    <ul className="ains-bars">
      {items.map((item) => {
        const line = (
          <>
            <span>
              {item.name}
              {item.detail && <small>{item.detail}</small>}
            </span>
            <b>{item.value}</b>
          </>
        );
        return (
          <li key={item.key}>
            {item.href ? <Link href={item.href}>{line}</Link> : <div>{line}</div>}
            <span className="ains-bar" aria-hidden="true">
              <i style={{ width: `${item.percent > 0 ? Math.max(1, Math.min(100, item.percent)) : 0}%`, background: item.color }} />
            </span>
          </li>
        );
      })}
    </ul>
  );
}

export function SectionHead({
  title,
  note,
  id,
  children,
}: {
  title: ReactNode;
  note?: ReactNode;
  id?: string;
  children?: ReactNode;
}) {
  return (
    <div className="ains-head">
      <h2 className="ains-h" id={id}>
        {title}
      </h2>
      {children}
      {note && <p className="ains-sub">{note}</p>}
    </div>
  );
}

export function Nothing({ title, children }: { title: string; children?: ReactNode }) {
  return (
    <div className="ains-none" role="status">
      <b>{title}</b>
      {children}
    </div>
  );
}

/** One check in a list of checks: what it looks at and how it went; open it to
 *  see the records. */
export function Check({
  title,
  note,
  ok,
  result,
  children,
}: {
  title: string;
  note: string;
  ok: boolean;
  result: string;
  children: ReactNode;
}) {
  const Mark = ok ? CircleCheck : TriangleAlert;
  return (
    <details className="ains-check">
      <summary data-ok={ok}>
        <Mark aria-hidden="true" />
        <h2>
          <b>{title}</b>
          <small>{note}</small>
        </h2>
        <span className="ains-check-result">{result}</span>
        <ChevronDown aria-hidden="true" />
      </summary>
      <div className="ains-check-body">{children}</div>
    </details>
  );
}

/** A finding inside a check: the record, what is wrong with it, and a way there. */
export function Finding({ title, note, children }: { title: ReactNode; note?: ReactNode; children?: ReactNode }) {
  return (
    <li>
      <div className="min-w-0">
        <p className="adm-title" dir="auto">
          {title}
        </p>
        {note && <p className="adm-meta">{note}</p>}
      </div>
      {children}
    </li>
  );
}
