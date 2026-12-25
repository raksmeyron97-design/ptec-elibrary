import { Star, StarHalf } from "lucide-react";

/** A rating to the nearest half, named once for a screen reader. */
export default function Stars({ rating, label }: { rating: number; label: string }) {
  const halves = Math.round(rating * 2);
  return (
    <span className="bkp-stars" role="img" aria-label={label}>
      {[1, 2, 3, 4, 5].map((n) => (
        <span key={n} data-on={halves >= n * 2 ? "" : undefined}>
          <Star aria-hidden="true" />
          {halves === n * 2 - 1 && <StarHalf className="bkp-half" aria-hidden="true" />}
        </span>
      ))}
    </span>
  );
}
