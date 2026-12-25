/** The Users page while it loads: band, figures, search, rows. */
export default function UserSkeleton() {
  return (
    <div className="ppl adm-page" aria-busy="true">
      <div className="adm-head" />
      <ul className="ppl-stats" aria-hidden="true" style={{ "--n": 5 } as React.CSSProperties}>
        {Array.from({ length: 5 }, (_, i) => (
          <li key={i}>
            <i className="skeleton" />
            <i className="skeleton" />
          </li>
        ))}
      </ul>
      <div className="ppl-wait" aria-hidden="true">
        {Array.from({ length: 8 }, (_, i) => (
          <i key={i} className="skeleton" />
        ))}
      </div>
    </div>
  );
}
