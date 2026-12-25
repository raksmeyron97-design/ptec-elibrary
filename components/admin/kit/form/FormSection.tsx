import "./styles";

/**
 * One named group of related fields: the heading at the side on a wide screen
 * and above the fields on a narrow one, closed by a hairline.
 *
 * A section is a question the user can answer — "Basic info", "Files" — not a
 * database table. Three to eight fields; a one-line explanation only when the
 * title does not already carry it. Server-component safe.
 */
export default function FormSection({
  id,
  title,
  description,
  action,
  children,
  className = "",
}: {
  /** For a link that opens the page at this section. */
  id?: string;
  title: React.ReactNode;
  description?: React.ReactNode;
  /** Affordance on the heading — "Add author", a state word. */
  action?: React.ReactNode;
  children: React.ReactNode;
  className?: string;
}) {
  return (
    <section id={id} className={`af-section scroll-mt-24 ${className}`}>
      <div className="af-section-head">
        <div>
          <h2 className="af-h">{title}</h2>
          {description && <p className="af-sub">{description}</p>}
        </div>
        {action && <div className="shrink-0">{action}</div>}
      </div>
      <div className="af-section-body">{children}</div>
    </section>
  );
}
