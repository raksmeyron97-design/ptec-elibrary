// The shapes of the two Learning Paths pages while a tapped link is on its way
// (components/layout/NavigationSkeleton.tsx) — and of the catalogue below its
// hero, for the page's own Suspense boundary. Sizes follow the real pages, so
// little moves when the content lands. Decorative: the caller announces it.

const Bar = ({ className }: { className: string }) => <div className={`skeleton rounded-md ${className}`} />;
/** On the navy heroes, which stay dark in both themes. */
const Ink = ({ className }: { className: string }) => (
  <div className={`skeleton rounded-md [--skeleton-base:rgba(255,255,255,.14)] [--skeleton-shine:rgba(255,255,255,.1)] ${className}`} />
);
const range = (n: number) => Array.from({ length: n }, (_, i) => i);

const Cell = ({ wide }: { wide: boolean }) => (
  <div className="flex min-w-0 items-center gap-4 px-[var(--page-gutter)] py-4 lg:px-6 lg:py-6">
    <Bar className="aspect-[1/1.414] w-14 shrink-0 rounded-l-sm rounded-r lg:w-[68px]" />
    <div className="min-w-0 flex-1 space-y-3">
      <Bar className={`h-4 ${wide ? "w-3/4" : "w-3/5"}`} />
      <Bar className="h-3 w-11/12" />
      <Bar className="h-3 w-2/5" />
      <Bar className="h-2.5 w-1/2" />
    </div>
  </div>
);

export function CatalogueSkeleton() {
  return (
    <div aria-hidden="true">
      <div className="mb-6 flex flex-wrap items-end justify-between gap-4">
        <div className="space-y-3">
          <Bar className="h-8 w-72 lg:h-9 lg:w-96" />
          <Bar className="h-4 w-64 lg:w-80" />
        </div>
        <Bar className="h-[42px] w-48 rounded-xl" />
      </div>
      <div className="max-lg:-mx-[var(--page-gutter)] lg:overflow-hidden lg:rounded-2xl lg:border lg:border-divider">
        <div className="hidden h-[50px] bg-paper lg:block" />
        {range(4).map((i) => (
          <div key={i} className="border-t border-divider max-lg:pb-2 max-lg:pt-5 lg:grid lg:grid-cols-[200px_1fr_1fr]">
            <div className="flex flex-col justify-center gap-3 max-lg:px-[var(--page-gutter)] lg:p-6">
              <Bar className="h-7 w-24" />
              <Bar className="hidden h-3 w-14 lg:block" />
            </div>
            <div className="lg:border-l lg:border-divider">
              <Cell wide={i % 2 === 0} />
            </div>
            <div className="max-lg:border-t lg:border-l border-divider">
              <Cell wide={i % 2 === 1} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}

/** The white card in both heroes: covers and a title, some text, one button. */
const HeroCard = () => (
  <div className="w-full rounded-2xl bg-bg-surface p-5 sm:p-7 lg:w-[440px] lg:shrink-0">
    <div className="flex items-center gap-4">
      <Bar className="h-[100px] w-24 shrink-0" />
      <div className="flex-1 space-y-3">
        <Bar className="h-3 w-1/2" />
        <Bar className="h-6 w-4/5" />
      </div>
    </div>
    <div className="mt-5 space-y-3">
      <Bar className="h-3 w-full" />
      <Bar className="h-3 w-11/12" />
      <Bar className="h-3 w-2/5" />
    </div>
    <Bar className="mt-7 h-12 w-full rounded-[10px]" />
  </div>
);

export function PathsPageSkeleton() {
  return (
    <>
      <div className="bg-plate pb-8 pt-5 lg:pb-14 lg:pt-7">
        <div className="page-container">
          <Ink className="h-3 w-56" />
          <div className="mt-8 flex flex-col gap-8 lg:mt-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            <div className="w-full space-y-5 lg:max-w-[600px]">
              <Ink className="h-4 w-52" />
              <Ink className="h-10 w-4/5 lg:h-14" />
              <Ink className="h-4 w-full" />
              <Ink className="h-4 w-3/5" />
              <div className="flex gap-9 pt-2">
                {range(3).map((i) => (
                  <Ink key={i} className="h-12 w-16" />
                ))}
              </div>
            </div>
            <HeroCard />
          </div>
        </div>
      </div>
      <div className="page-container pt-9 lg:pt-[60px]">
        <CatalogueSkeleton />
      </div>
    </>
  );
}

export function PathPageSkeleton() {
  return (
    <>
      <div className="bg-plate pb-8 pt-5 lg:pb-14 lg:pt-7">
        <div className="page-container">
          <Ink className="h-3 w-64" />
          <div className="mt-8 flex flex-col gap-8 lg:mt-10 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            <div className="w-full space-y-5 lg:max-w-[680px]">
              <Ink className="h-9 w-11/12 lg:h-12 lg:w-4/5" />
              <Ink className="h-5 w-4/5" />
              <Ink className="h-4 w-full" />
              <Ink className="h-4 w-full" />
              <Ink className="h-4 w-1/2" />
              <div className="flex flex-wrap gap-x-6 gap-y-3 pt-2">
                {range(5).map((i) => (
                  <Ink key={i} className="h-4 w-24" />
                ))}
              </div>
            </div>
            <HeroCard />
          </div>
        </div>
      </div>
      <div className="page-container grid gap-16 pt-9 lg:grid-cols-[260px_minmax(0,1fr)] lg:pt-[60px]">
        <div className="hidden space-y-4 lg:block">
          {range(7).map((i) => (
            <Bar key={i} className={`h-4 ${i % 2 ? "w-4/5" : "w-3/5"}`} />
          ))}
        </div>
        <div>
          <Bar className="h-8 w-56" />
          <div className="mt-4 divide-y divide-divider border-y border-divider">
            {range(3).map((i) => (
              <div key={i} className="flex gap-3.5 py-5">
                <Bar className="size-5 shrink-0 rounded-full" />
                <Bar className="h-4 w-4/5" />
              </div>
            ))}
          </div>
          <Bar className="mt-12 h-8 w-44" />
          <div className="mt-5 divide-y divide-divider overflow-hidden rounded-[14px] border border-divider">
            {range(5).map((i) => (
              <div key={i} className="flex items-center gap-4 px-4 py-5 lg:px-6">
                <Bar className="size-11 shrink-0 rounded-[10px]" />
                <div className="flex-1 space-y-3">
                  <Bar className="h-4 w-1/2" />
                  <Bar className="h-3 w-1/3" />
                </div>
              </div>
            ))}
          </div>
        </div>
      </div>
    </>
  );
}
