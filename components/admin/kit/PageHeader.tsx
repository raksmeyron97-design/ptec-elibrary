import { Fragment } from "react";

/**
 * Canonical page heading for admin sections: a navy band across the column
 * with an optional trail, one h1 per page, an optional supporting line, and an
 * actions slot. Server-component safe.
 *
 * It is the first thing on a page: the band pulls itself up over the page's
 * top padding (`.adm-head`, app/admin-shell.css). Buttons passed as `actions`
 * keep their usual classes; the band turns the brand-coloured one gold and
 * outlines the rest.
 */
export default function PageHeader({
  breadcrumb,
  title,
  description,
  actions,
}: {
  /** Rendered above the title — pass a <Breadcrumb /> or any nav element. */
  breadcrumb?: React.ReactNode;
  title: React.ReactNode;
  description?: React.ReactNode;
  actions?: React.ReactNode;
}) {
  return (
    <div className="adm-head">
      <div>
        {breadcrumb && <div className="adm-head-trail">{breadcrumb}</div>}
        <h1>{typeof title === "string" ? twoTone(title) : title}</h1>
        {/* `div`, not `p` — see EmptyState: a React.ReactNode slot cannot live
            in a paragraph without risking a hydration mismatch. */}
        {description && <div className="adm-head-note">{description}</div>}
      </div>
      {actions && <div className="adm-head-actions">{actions}</div>}
    </div>
  );
}

/**
 * "Data Quality" → the last word in gold. Only for a short plain English name:
 * Khmer does not put spaces between words, and in a record's own title
 * ("Edit: Holiday hours") the last word means nothing by itself.
 */
function twoTone(title: string): React.ReactNode {
  const words = title.split(" ");
  if (words.length < 2 || words.length > 3 || !words.every((w) => /^[A-Za-z-]+$/.test(w))) return title;
  return (
    <Fragment>
      {words.slice(0, -1).join(" ")} <em>{words[words.length - 1]}</em>
    </Fragment>
  );
}
