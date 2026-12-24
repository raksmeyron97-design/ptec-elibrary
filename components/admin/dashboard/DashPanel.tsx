import type { ReactNode } from "react";

/**
 * One section of the dashboard: a navy heading, a quiet note beside it, one
 * action at the end of the line, then the data. The rule above a section and
 * the space around it come from the row it stands in (`.dash-row`).
 *
 * `inTab` is for a section shown behind a small tab: the tab already carries
 * its name, so the heading is kept for screen readers only.
 */
export default function DashPanel({
  id,
  title,
  note,
  action,
  inTab = false,
  children,
}: {
  /** Prefix for the heading id the section is labelled by. */
  id: string;
  title: ReactNode;
  note?: ReactNode;
  /** A link or a button, never a second heading. */
  action?: ReactNode;
  inTab?: boolean;
  children: ReactNode;
}) {
  const headingId = `${id}-heading`;
  if (inTab) {
    return (
      <section aria-labelledby={headingId}>
        <h2 id={headingId} className="sr-only">
          {title}
        </h2>
        {(note || action) && (
          <div className="dash-panel-line">
            <p className="dash-note">{note}</p>
            {action}
          </div>
        )}
        {children}
      </section>
    );
  }
  return (
    <section aria-labelledby={headingId} className="dash-sec">
      <div className="dash-head">
        <div>
          <h2 id={headingId} className="dash-h">
            {title}
          </h2>
          {note && <p className="dash-note">{note}</p>}
        </div>
        {action}
      </div>
      {children}
    </section>
  );
}
