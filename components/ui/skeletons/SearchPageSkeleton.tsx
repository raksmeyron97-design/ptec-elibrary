import { BarBones, Bone, FacetBones, ListBones, PreviewBones, RelatedBones } from "@/app/[locale]/(public)/search/SearchBones";

/**
 * /search's streaming fallback: the search bar, the tabs, the filters, the
 * list and the preview, each in the page's own boxes, so nothing moves when
 * the answer lands. The photo band and the title are not here — they are in
 * the segment's layout, which stays on screen while this comes and goes.
 *
 * Since Phase 9.3 the page renders its first results on the server, so it is
 * dynamic, and a dynamic page's content always arrives after the shell's first
 * flush — this paints on every document load, not only on a client-side
 * navigation.
 */
export default function SearchPageSkeleton() {
  return (
    <div aria-hidden="true" className="sr-waiting">
      <div className="sr-band">
        <div className="page-container">
          <div className="sr-find"><div className="sr-box-wrap"><div className="sr-box" /></div></div>
          <div className="sr-tabs">
            {["28px", "56px", "60px", "64px", "116px", "104px"].map((w) => (
              <span key={w} className="sr-tab"><Bone w={w} /></span>
            ))}
          </div>
        </div>
      </div>
      <div className="sr-main">
        <div className="page-container sr-cols">
          <aside className="sr-side"><FacetBones /></aside>
          <div className="sr-results">
            <BarBones />
            <div className="sr-head"><p className="sr-heading font-record"><Bone w="240px" /></p></div>
            <RelatedBones />
            <ListBones />
          </div>
          <aside className="sr-rail"><PreviewBones /></aside>
        </div>
      </div>
    </div>
  );
}
