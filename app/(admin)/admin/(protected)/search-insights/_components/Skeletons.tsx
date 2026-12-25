/** What a tab shows while its numbers load: the same shapes, still empty. */
const Wait = ({ className }: { className: string }) => <div className={`dash-wait ${className}`} />;

export function FiguresWait({ count = 5 }: { count?: number }) {
  return (
    <div className="ains-figures" style={{ "--ains-n": count } as React.CSSProperties} aria-hidden="true">
      {Array.from({ length: count }, (_, i) => (
        <div key={i}>
          <Wait className="mt-1 h-8 w-24" />
          <Wait className="mt-3 h-4 w-32" />
          <Wait className="mt-2 h-4 w-28" />
        </div>
      ))}
    </div>
  );
}

export function OverviewWait() {
  return (
    <div className="ains-two" aria-hidden="true">
      <Wait className="h-[440px]" />
      <Wait className="h-[440px]" />
    </div>
  );
}

export function TableWait() {
  return (
    <div className="space-y-4 pt-5" aria-hidden="true">
      {Array.from({ length: 9 }, (_, i) => (
        <Wait key={i} className="h-11" />
      ))}
    </div>
  );
}
