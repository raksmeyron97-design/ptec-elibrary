import type { ReactNode } from "react";
import { getLocale, getTranslations } from "next-intl/server";
import type { Review } from "@/app/actions/reviews";
import { shortDate } from "@/lib/short-date";
import Stars from "./Stars";

const SHOWN = 3;

/** The average and its spread on one side, what readers wrote on the other. */
export default async function BookReviews({ reviews, form }: { reviews: Review[]; form: ReactNode }) {
  const [t, tActions, locale] = await Promise.all([
    getTranslations("bookDetail"),
    getTranslations("resourceActions"),
    getLocale(),
  ]);
  const total = reviews.length;
  const shown = total > SHOWN + 1 ? SHOWN : total;
  const average = total > 0 ? reviews.reduce((sum, r) => sum + r.rating, 0) / total : 0;

  const item = (review: Review) => (
    <li key={review.id}>
      <p>
        <strong>{review.profiles?.full_name || tActions("reviewerFallback")}</strong>
        <time dateTime={review.created_at}>{shortDate(new Date(review.created_at), locale)}</time>
      </p>
      <Stars rating={review.rating} label={t("ratingOutOf", { rating: review.rating })} />
      {review.content && <p className="bkp-review-text">{review.content}</p>}
    </li>
  );

  return (
    <div className="bkp-reviews" data-empty={total === 0 ? "" : undefined}>
      <div>
        {total > 0 ? (
          <>
            <p className="bkp-average">{average.toFixed(1)}</p>
            <p>
              <Stars rating={average} label={t("ratingOutOf", { rating: average.toFixed(1) })} />{" "}
              {tActions("reviewCount", { count: total })}
            </p>
            <ul className="bkp-spread">
              {[5, 4, 3, 2, 1].map((star) => {
                const count = reviews.filter((r) => r.rating === star).length;
                return (
                  <li key={star}>
                    <span>{star}</span>
                    <span className="bkp-bar" aria-hidden="true">
                      <span style={{ width: `${(count / total) * 100}%` }} />
                    </span>
                    <span>{count}</span>
                  </li>
                );
              })}
            </ul>
          </>
        ) : (
          <p>{tActions("reviewsEmpty")}</p>
        )}
        {form}
      </div>
      {total > 0 && (
        <div>
          <ul className="bkp-review-list">{reviews.slice(0, shown).map(item)}</ul>
          {shown < total && (
            <details>
              <summary className="bkp-link">{t("showAllReviews", { count: total })}</summary>
              <ul className="bkp-review-list">{reviews.slice(shown).map(item)}</ul>
            </details>
          )}
        </div>
      )}
    </div>
  );
}
