import { getLocale, getTranslations } from "next-intl/server";
import { ExternalLink, UserRound } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { KOHA_OPAC_ACCOUNT_URL } from "@/lib/opac/links";

/**
 * "Borrowing printed books?" — the Physical Library's way into a reader's own
 * library account, which lives in the public Koha OPAC, not here.
 * Loans, due dates and holds are Koha's; this page is the catalogue a reader
 * searches. A plain link, server-rendered: no request to Koha, so an OPAC that
 * is down costs this page nothing. The Khmer note also says the OPAC's menus
 * are in English, which is where a Khmer reader is going.
 *
 * The one component that writes the account link on the catalog page
 * (lib/opac/links.test.ts), drawn where the design puts it:
 *
 *   card  the foot of the navy visit card (and the phone's borrowing card):
 *         the question, a full-width gold button, the note;
 *   tile  the borrowing tile that fills the last row of results: an eyebrow,
 *         one serif line, the gold button and the borrowing policy.
 *
 * Both sit on navy, so both are drawn in white and light gold.
 */
const GOLD_BUTTON =
  "focus-field group inline-flex min-h-11 items-center justify-center gap-2 rounded-[10px] bg-gold-200 px-4 " +
  "text-[15px] font-semibold text-plate transition-colors hover:bg-gold-300 [--focus-color:var(--color-white)]";

export default async function LibraryAccountStrip({ variant = "card" }: { variant?: "card" | "tile" }) {
  const [t, tNav, locale] = await Promise.all([getTranslations("catalogs"), getTranslations("nav"), getLocale()]);
  const km = locale === "km";
  const kh = km ? "font-kh leading-[1.75]" : "";

  const button = (extra: string) => (
    <a href={KOHA_OPAC_ACCOUNT_URL} target="_blank" rel="noopener noreferrer" className={`${GOLD_BUTTON} ${extra}`}>
      <UserRound className="size-4 shrink-0" aria-hidden="true" />
      <span className={kh}>{tNav("libraryAccount")}</span>
      <ExternalLink className="size-3.5 shrink-0" aria-hidden="true" />
      <span className="sr-only">({tNav("opensNewTab")})</span>
    </a>
  );

  if (variant === "tile") {
    return (
      <div className="flex min-w-0 flex-col items-start">
        <p className={`text-[13px] font-semibold text-gold-200 ${km ? "font-kh leading-[1.75]" : "uppercase tracking-[0.08em]"}`}>
          {t("accountTitle")}
        </p>
        <p className={`mt-2 max-w-[440px] font-record text-[20px] font-semibold text-white ${km ? "font-kh text-[18px] leading-[1.75]" : "leading-snug"}`}>
          {t("accountTileText")}
        </p>
        <div className="mt-4 flex flex-wrap items-center gap-2.5">
          {button("")}
          <Link
            href="/policy"
            className={`focus-field inline-flex min-h-11 items-center rounded-[10px] border border-white/35 px-4 text-[15px] font-semibold text-white transition-colors hover:border-white/60 hover:bg-white/10 [--focus-color:var(--color-white)] ${kh}`}
          >
            {t("borrowPolicy")}
          </Link>
        </div>
      </div>
    );
  }

  return (
    <div className="border-t border-white/15 pt-4">
      <p className={`text-[15px] font-semibold text-white ${kh || "leading-normal"}`}>{t("accountTitle")}</p>
      {button("mt-3 w-full")}
      <p className={`mt-2.5 text-[13px] text-white/75 ${kh || "leading-relaxed"}`}>
        {t("accountOpensNote")}
      </p>
    </div>
  );
}
