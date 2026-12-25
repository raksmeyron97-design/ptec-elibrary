"use client";

import { lazy, Suspense, useEffect, useRef, useState, type ReactNode } from "react";
import { ArrowRight, ChevronLeft, ChevronRight } from "lucide-react";
import { useTranslations } from "next-intl";
import { Link } from "@/i18n/navigation";

/** Page 1 of a library file is its cover, which the first tile already shows. */
const FIRST_PAGE = 2;
const PAGES_SHOWN = 5;

// react-pdf touches DOMMatrix when its module loads, so it is asked for only
// once the row is near, which never happens on the server.
const LookInsidePages = lazy(() => import("./LookInsidePages"));

/**
 * The first pages of the book in one sideways row: the cover, a few pages, and
 * the way into the reader.
 *
 * The pages are drawn from the book's own file through the same route the
 * reader uses, so its rules decide who gets them. Nothing is fetched until the
 * row is about to be seen, and nothing at all for a visitor who is not signed
 * in, on a data-saving connection, or when the file cannot be opened: the
 * cover and the way in stay either way.
 */
export default function LookInside({
  slug,
  fileSrc,
  totalPages,
  canSeePages,
  signInHref,
  cover,
}: {
  slug: string;
  fileSrc: string;
  totalPages: number | null;
  canSeePages: boolean;
  /** Set for a visitor who is not signed in. */
  signInHref: string | null;
  cover: ReactNode;
}) {
  const t = useTranslations("bookDetail");
  const strip = useRef<HTMLUListElement>(null);
  const [near, setNear] = useState(false);
  const [failed, setFailed] = useState(false);
  const [ends, setEnds] = useState({ start: true, end: true });

  const last = Math.min(FIRST_PAGE + PAGES_SHOWN - 1, totalPages ?? FIRST_PAGE + PAGES_SHOWN - 1);
  const pages = canSeePages && !failed ? Array.from({ length: Math.max(0, last - FIRST_PAGE + 1) }, (_, i) => FIRST_PAGE + i) : [];
  const rest = totalPages ? totalPages - (pages.at(-1) ?? 1) : 0;

  useEffect(() => {
    const row = strip.current;
    if (!row || !canSeePages) return;
    const observer = new IntersectionObserver(
      ([entry]) => {
        if (!entry.isIntersecting) return;
        observer.disconnect();
        const link = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection;
        if (link?.saveData) setFailed(true);
        else setNear(true);
      },
      { rootMargin: "200px" },
    );
    observer.observe(row);
    return () => observer.disconnect();
  }, [canSeePages]);

  // The arrows: which way there is still something to see.
  useEffect(() => {
    const row = strip.current;
    if (!row) return;
    const check = () =>
      setEnds({ start: row.scrollLeft <= 4, end: row.scrollLeft + row.clientWidth >= row.scrollWidth - 4 });
    check();
    row.addEventListener("scroll", check, { passive: true });
    const resized = new ResizeObserver(check);
    resized.observe(row);
    return () => {
      row.removeEventListener("scroll", check);
      resized.disconnect();
    };
  }, [pages.length]);

  const move = (way: 1 | -1) =>
    strip.current?.scrollBy({
      left: way * strip.current.clientWidth * 0.8,
      behavior: matchMedia("(prefers-reduced-motion: reduce)").matches ? "auto" : "smooth",
    });

  const blank = pages.map((page) => (
    <li key={page}>
      <div className="bkp-sheet" />
      {t("pageLabel", { page })}
    </li>
  ));

  return (
    <>
      <div className="bkp-head">
        <div>
          <h2 id="reader-heading">{t("preview")}</h2>
          <p>{signInHref ? t("lookInsideSignIn") : t("lookInsideHint")}</p>
        </div>
        {!(ends.start && ends.end) && (
          <div className="bkp-arrows">
            <button type="button" disabled={ends.start} onClick={() => move(-1)} aria-label={t("lookInsideEarlier")}>
              <ChevronLeft aria-hidden="true" />
            </button>
            <button type="button" disabled={ends.end} onClick={() => move(1)} aria-label={t("lookInsideNext")}>
              <ChevronRight aria-hidden="true" />
            </button>
          </div>
        )}
      </div>
      <ul ref={strip} className="bkp-strip" tabIndex={0} aria-labelledby="reader-heading">
        <li>
          <div className="bkp-sheet">{cover}</div>
          {t("cover")}
        </li>
        {pages.length > 0 && near ? (
          <Suspense fallback={blank}>
            <LookInsidePages slug={slug} fileSrc={fileSrc} pages={pages} onFail={() => setFailed(true)} />
          </Suspense>
        ) : (
          blank
        )}
        <li>
          <div className="bkp-sheet bkp-sheet--end">
            {rest > 0 && <span>{t("morePages", { count: rest })}</span>}
            {signInHref ? (
              // /auth is outside the locale scheme: a plain link.
              <a href={signInHref} className="bkp-link">
                {t("signInToRead")}
                <ArrowRight aria-hidden="true" />
              </a>
            ) : (
              <Link href={`/books/${slug}/read`} className="bkp-link">
                {t("openTheReader")}
                <ArrowRight aria-hidden="true" />
              </Link>
            )}
          </div>
        </li>
      </ul>
    </>
  );
}
