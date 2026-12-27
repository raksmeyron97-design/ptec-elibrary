// "Find it on the shelf": what the two halves of the call number mean, the
// books that stand beside this one, and the three steps of borrowing it.
//
// The parts are explained only when the call number reads as one
// (lib/catalogs/shelf-order.ts), and the subject is named only when the
// record's own Dewey class covers its number — nothing here is guessed.

import { getTranslations } from "next-intl/server";
import ShelfRow, { type Spine } from "./ShelfRow";
import { HEADING, LEAD, SECTION, SUBHEADING } from "./styles";
import type { CallNumber } from "@/lib/catalogs/shelf-order";
import { khmerLang } from "@/lib/catalogs/card-data";
import { listingNumber } from "@/lib/books/listing";

export default async function FindOnShelf({
  call,
  subject,
  spines,
  days,
  locale,
}: {
  call: CallNumber | null;
  /** The class this number falls in ("Philosophy and psychology"), or null. */
  subject: string | null;
  /** This book among its neighbours; fewer than two draws no shelf. */
  spines: Spine[];
  days: { students: number; staff: number } | null;
  locale: string;
}) {
  const t = await getTranslations("catalogs.record");
  const num = (n: number) => listingNumber(n, locale);
  const big = "font-record text-[44px] font-bold leading-[1.15] lg:text-[56px]";
  const partTitle = "mt-1 text-[16px] font-bold leading-[1.6] text-text-heading";
  const partBody = "max-w-[40ch] text-[15px] leading-[1.65] text-text-body [&:lang(km)]:leading-[1.85]";
  const steps = [
    [t("step1Title"), t("step1Body")],
    [t("step2Title"), t("step2Body")],
    [t("step3Title"), days ? t("step3Days", { students: num(days.students), staff: num(days.staff) }) : t("step3Body")],
  ];

  return (
    <section id="shelf" aria-labelledby="shelf-title" className={SECTION}>
      <h2 id="shelf-title" className={HEADING}>{t("shelfHeading")}</h2>
      <p className={LEAD}>{t("shelfIntro")}</p>

      {call && (
        <div className="mt-6 grid gap-6 sm:grid-cols-2 sm:gap-12">
          <div>
            <p className={`${big} text-brand`}>{call.number}</p>
            <h3 className={partTitle}>{t("numberTitle")}</h3>
            <p className={partBody}>
              {subject ? t("numberBodySubject", { subject, number: call.number }) : t("numberBody", { number: call.number })}
            </p>
          </div>
          {call.letters && (
            <div>
              <p lang={khmerLang(call.letters)} className={`${big} break-words text-gold-700 dark:text-gold-300`}>{call.letters}</p>
              <h3 className={partTitle}>{t("lettersTitle")}</h3>
              <p className={partBody}>{t("lettersBody")}</p>
            </div>
          )}
        </div>
      )}

      {spines.length > 1 && (
        <div className="mt-10 print:hidden">
          <h3 className={SUBHEADING}>{t("neighboursHeading")}</h3>
          <p className="text-[15px] leading-[1.7] text-text-body">{t("neighboursHint")}</p>
          <ShelfRow spines={spines} labels={{ thisBook: t("thisBook"), view: t("viewBook"), row: t("neighboursHeading") }} />
        </div>
      )}

      <h3 className={`${SUBHEADING} mt-10`}>{t("borrowHeading")}</h3>
      <ol className="mt-3 grid gap-5 md:grid-cols-3 md:gap-8">
        {steps.map(([title, body], i) => (
          <li key={title} className="flex gap-3.5">
            <span aria-hidden className="w-4 shrink-0 font-record text-[26px] font-bold leading-[1.1] text-gold-700 dark:text-gold-300">
              {num(i + 1)}
            </span>
            <div>
              <h4 className="text-[16px] font-bold leading-[1.6] text-text-heading">{title}</h4>
              <p className="text-[15px] leading-[1.65] text-text-body [&:lang(km)]:leading-[1.85]">{body}</p>
            </div>
          </li>
        ))}
      </ol>
    </section>
  );
}
