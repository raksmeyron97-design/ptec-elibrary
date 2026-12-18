// Placeholder for the "Popular right now" section while its shelves load:
// the same container, heading block, tab row and six-cover row as
// PopularShelf, so nothing moves when the real section arrives.
export default function PopularShelfSkeleton() {
  return (
    <section aria-hidden className="border-b border-divider">
      <div className="page-container py-16 lg:py-24">
        <div className="mb-10 space-y-4">
          <div className="h-3 w-36 rounded skeleton" />
          <div className="h-9 w-80 max-w-full rounded skeleton lg:h-11" />
        </div>
        <div className="mb-7 flex gap-8 border-b border-divider pb-3">
          {Array.from({ length: 4 }).map((_, i) => (
            <div key={i} className="h-5 w-24 rounded skeleton" />
          ))}
        </div>
        <div className="flex gap-4 overflow-hidden pt-2 sm:grid sm:grid-cols-3 sm:gap-x-6 sm:gap-y-8 lg:grid-cols-6">
          {Array.from({ length: 6 }).map((_, i) => (
            <div key={i} className="w-[148px] shrink-0 sm:w-auto">
              <div className="aspect-[2/3] w-full rounded-lg skeleton" />
              <div className="mt-3 h-4 w-[90%] rounded skeleton" />
              <div className="mt-2 h-3 w-2/3 rounded skeleton" />
            </div>
          ))}
        </div>
      </div>
    </section>
  );
}
