// Placeholder for the "Latest from the library" section while posts load:
// the same container, heading block, 16:10 lead, two 4:3 photos and rows as
// NewsSection, so nothing moves when the real section arrives.
export default function NewsSkeleton() {
  return (
    <section aria-hidden className="border-b border-divider">
      <div className="page-container py-16 lg:py-24">
        <div className="mb-10 space-y-4">
          <div className="h-3 w-32 rounded skeleton" />
          <div className="h-9 w-72 max-w-full rounded skeleton lg:h-11" />
        </div>
        <div className="grid gap-12 lg:grid-cols-[minmax(0,1.15fr)_minmax(0,1fr)] lg:gap-14">
          <div>
            <div className="aspect-[16/10] w-full rounded-2xl skeleton" />
            <div className="mt-5 h-4 w-40 rounded skeleton" />
            <div className="mt-3 h-7 w-3/4 rounded skeleton" />
            <div className="mt-3 h-4 w-full rounded skeleton" />
          </div>
          <div>
            <div className="grid gap-6 sm:grid-cols-2">
              {Array.from({ length: 2 }).map((_, i) => (
                <div key={i}>
                  <div className="aspect-[4/3] w-full rounded-xl skeleton" />
                  <div className="mt-3 h-3 w-28 rounded skeleton" />
                  <div className="mt-2 h-4 w-5/6 rounded skeleton" />
                </div>
              ))}
            </div>
            <div className="mt-8 space-y-6 border-t border-divider pt-4">
              {Array.from({ length: 3 }).map((_, i) => (
                <div key={i} className="h-4 w-4/5 rounded skeleton" />
              ))}
            </div>
          </div>
        </div>
      </div>
    </section>
  );
}
