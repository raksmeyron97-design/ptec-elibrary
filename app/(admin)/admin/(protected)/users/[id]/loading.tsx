/** One reader's page while it loads: band, tabs, then the two columns. */
export default function UserProfileLoading() {
  return (
    <div className="ppl adm-page" aria-busy="true">
      <div className="adm-head" />
      <div className="ppl-wait" aria-hidden="true">
        {Array.from({ length: 7 }, (_, i) => (
          <i key={i} className="skeleton" />
        ))}
      </div>
    </div>
  );
}
