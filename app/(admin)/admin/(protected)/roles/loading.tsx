/** The Roles page while it loads: band, figures, then the list and the features. */
export default function Loading() {
  return (
    <div className="ppl adm-page" aria-busy="true">
      <div className="adm-head" />
      <ul className="ppl-stats" aria-hidden="true">
        {Array.from({ length: 4 }, (_, i) => (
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
