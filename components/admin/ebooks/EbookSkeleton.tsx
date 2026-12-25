/** The zones of a book page while its data is on the way, in their real places
 *  and sizes, so nothing moves when it arrives. */
export function TabsSkeleton() {
  return (
    <div className="adm-tabs ebk-wait-tabs">
      {Array.from({ length: 5 }, (_, i) => (
        <span key={i} className="skeleton" />
      ))}
    </div>
  );
}

export function FiguresSkeleton() {
  return (
    <div className="ebk-figures">
      {Array.from({ length: 4 }, (_, i) => (
        <div key={i} className="ebk-wait-figure">
          <span className="skeleton" />
          <span className="skeleton" />
        </div>
      ))}
    </div>
  );
}

export function ViewsSkeleton({ count }: { count: number }) {
  return (
    <div className="ebk-views ebk-wait-views">
      {Array.from({ length: count }, (_, i) => (
        <span key={i} className="skeleton" />
      ))}
    </div>
  );
}

export function ToolsSkeleton({ picks }: { picks: number }) {
  return (
    <div className="adm-tools ebk-tools">
      <span className="ebk-wait-field skeleton" />
      {Array.from({ length: picks }, (_, i) => (
        <span key={i} className="ebk-pick skeleton" />
      ))}
    </div>
  );
}

export function RowsSkeleton({ rows = 6 }: { rows?: number }) {
  return (
    <div className="ebk-wait-rows">
      {Array.from({ length: rows }, (_, i) => (
        <div key={i}>
          <span className="ebk-cover ebk-cover--row skeleton" />
          <div>
            <span className="skeleton" />
            <span className="skeleton" />
          </div>
        </div>
      ))}
    </div>
  );
}
