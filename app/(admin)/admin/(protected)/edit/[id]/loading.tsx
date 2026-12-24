import "@/app/admin-form.css";

/** Same frame as the page: band, tabs, then the form and its side column. */
export default function Loading() {
  return (
    <div className="adm-page af-shell" aria-busy="true">
      <div className="adm-head">
        <div className="h-[74px]" />
      </div>
      <div className="skeleton mb-8 h-6 w-72 max-w-full rounded" />
      <div className="grid gap-14 xl:grid-cols-[minmax(0,1fr)_312px]">
        <div className="space-y-8">
          {[148, 320, 120].map((height) => (
            <div key={height} className="skeleton rounded-lg" style={{ height }} />
          ))}
        </div>
        <div className="skeleton hidden h-[420px] rounded-lg xl:block" />
      </div>
    </div>
  );
}
