import SmartBookCover from "@/components/ui/books/SmartBookCover";

/** Where each cover of a fanned set sits, as shares of the box: front, middle, back. */
const FAN = [
  { left: "0%", width: "74%", zIndex: 3 },
  { left: "24%", width: "66%", zIndex: 2 },
  { left: "44%", width: "56%", zIndex: 1 },
];

/**
 * The real books of a path, standing for it: one cover for a grade's path,
 * three fanned for a complete set. Decorative — the path's title is always
 * beside it — so it is hidden from assistive tech.
 */
export default function PathCovers({
  covers,
  title,
  fan = false,
  priority = false,
  className,
}: {
  covers: readonly string[];
  /** Seeds the generated cover when no book of the path has one. */
  title: string;
  fan?: boolean;
  priority?: boolean;
  /** Sets the width. */
  className: string;
}) {
  const shown = fan && covers.length > 1 ? covers.slice(0, 3) : covers.slice(0, 1);
  const spread = shown.length > 1;
  return (
    <span aria-hidden="true" className={`lp-covers relative block shrink-0 ${spread ? "aspect-[10/10.5]" : "aspect-[1/1.414]"} ${className}`}>
      {(shown.length > 0 ? shown : [null]).map((url, i) => (
        <span
          key={url ?? "generated"}
          className="lp-cover absolute bottom-0 block aspect-[1/1.414] overflow-hidden rounded-r-[5px] rounded-l-[2px] shadow-[0_6px_12px_-6px_rgb(14_27_63/0.45)] ring-1 ring-black/10"
          style={spread ? FAN[i] : { left: 0, width: "100%" }}
        >
          <SmartBookCover coverUrl={url} title={title} variant="thumbnail" sizes="96px" priority={priority} />
        </span>
      ))}
    </span>
  );
}
