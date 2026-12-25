import "@/app/admin-form.css";

/** The frame of the add and edit pages while they load. */
export default function FormLoading({ aside = false }: { aside?: boolean }) {
  return (
    <div className="adm-page af-shell" aria-busy="true">
      <div className="adm-head">
        <div className="h-[74px]" />
      </div>
      <div className={aside ? "grid gap-14 xl:grid-cols-[minmax(0,1fr)_312px]" : "mx-auto max-w-[920px]"}>
        <div className="space-y-8">
          {(aside ? [28, 300, 180] : [40, 64, 240]).map((height) => (
            <div key={height} className="skeleton rounded-lg" style={{ height }} />
          ))}
        </div>
        {aside && <div className="skeleton hidden h-[380px] rounded-lg xl:block" />}
      </div>
    </div>
  );
}
