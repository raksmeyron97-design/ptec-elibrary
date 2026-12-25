import { PageHeader } from "@/components/admin/kit";

/** The page's own band, then its figures, tabs, tools and rows, still empty. */
export default function CatalogLoading({
  title,
  description,
  label,
  stats = 4,
  rows = 6,
  covers = true,
}: {
  title: string;
  description: string;
  /** "Loading", for screen readers. */
  label: string;
  stats?: number;
  rows?: number;
  covers?: boolean;
}) {
  return (
    <div className="adm-page cat">
      <PageHeader title={title} description={description} />
      <ul className="cat-stats" data-count={stats} aria-hidden="true">
        {Array.from({ length: stats }, (_, i) => (
          <li key={i}>
            <b className="skeleton" />
            <span className="skeleton" />
          </li>
        ))}
      </ul>
      <div role="status" aria-label={label}>
        <div className="cat-wait-tabs">
          {Array.from({ length: 4 }, (_, i) => (
            <span key={i} className="skeleton" />
          ))}
        </div>
        <div className="cat-wait-tools">
          <span className="skeleton" />
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
        <div className="cat-wait-rows">
          {Array.from({ length: rows }, (_, i) => (
            <div key={i}>
              {covers && <span className="skeleton" />}
              <div>
                <span className="skeleton" />
                <span className="skeleton" />
              </div>
            </div>
          ))}
        </div>
      </div>
    </div>
  );
}
