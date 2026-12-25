/** The theses page while it loads: the band, the figures and the first rows. */
export default function ThesisSkeleton() {
  return (
    <div className="adm-page" aria-hidden="true">
      <div className="adm-head">
        <div className="skeleton h-9 w-56 rounded opacity-20" />
      </div>
      <div className="skeleton mt-6 h-16 rounded" />
      <div className="skeleton mt-6 h-10 rounded" />
      {Array.from({ length: 8 }, (_, i) => (
        <div key={i} className="mt-5 flex items-center gap-4">
          <div className="skeleton ct-cover" />
          <div className="skeleton h-5 flex-1 rounded" />
        </div>
      ))}
    </div>
  );
}
