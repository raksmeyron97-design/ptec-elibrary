/** What a view shows while its numbers load: the same rows, still empty, so
 *  nothing moves when they arrive. */

function Wait({ className }: { className: string }) {
  return <div className={`dash-wait ${className}`} aria-hidden="true" />;
}

function Lines({ rows }: { rows: number }) {
  return (
    <div className="space-y-4">
      <Wait className="h-6 w-44" />
      {Array.from({ length: rows }, (_, i) => (
        <Wait key={i} className="h-11" />
      ))}
    </div>
  );
}

export function OverviewSkeleton() {
  return (
    <div className="dash-view" role="status" aria-label="Loading">
      <div className="dash-row dash-row--aside">
        <div className="dash-sec">
          <div className="dash-figures">
            {Array.from({ length: 4 }, (_, i) => (
              <Wait key={i} className="h-[104px]" />
            ))}
          </div>
          <Wait className="mt-10 h-[440px]" />
        </div>
        <div className="dash-sec">
          <Lines rows={8} />
        </div>
      </div>
    </div>
  );
}

/** The other four views: a row of figures, then a table beside a list. */
export function FiguresSkeleton({ figures }: { figures: number }) {
  return (
    <div className="dash-view" role="status" aria-label="Loading">
      <div className="dash-row">
        <div className="dash-figures" style={{ "--n": figures } as React.CSSProperties}>
          {Array.from({ length: figures }, (_, i) => (
            <Wait key={i} className="h-[104px]" />
          ))}
        </div>
      </div>
      <div className="dash-row">
        <div className="dash-sec">
          <Lines rows={8} />
        </div>
      </div>
    </div>
  );
}
