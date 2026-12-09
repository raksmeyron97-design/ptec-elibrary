/**
 * Placeholder matching PathCard's real proportions — meta line, two-line
 * title, two-line description, then the footer row pinned to the bottom. No
 * cover: the card draws one only when the path has an image, and reserving
 * one here would shift the layout for every path that does not.
 *
 * `.paths-skeleton` sweeps a gradient and is disabled under
 * prefers-reduced-motion (globals.css).
 */
export default function PathCardSkeleton() {
  return (
    <div aria-hidden="true" className="flex h-full flex-col rounded-card border border-divider bg-bg-surface p-5">
      <div className="paths-skeleton h-3 w-32 rounded-md" />
      <div className="paths-skeleton mt-3 h-4 w-11/12 rounded-md" />
      <div className="paths-skeleton mt-2 h-4 w-2/3 rounded-md" />
      <div className="paths-skeleton mt-3 h-3 w-full rounded-md" />
      <div className="paths-skeleton mt-2 h-3 w-4/5 rounded-md" />
      <div className="mt-auto flex items-center justify-between pt-5">
        <div className="paths-skeleton h-3 w-24 rounded-md" />
        <div className="paths-skeleton h-3 w-20 rounded-md" />
      </div>
    </div>
  );
}
