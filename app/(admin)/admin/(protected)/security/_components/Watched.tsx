import { useTranslations } from "next-intl";
import { SectionHead } from "@/components/admin/insights/parts";
import { getDetectionCoverage } from "@/lib/admin/security-console";
import { Risk, useSecurityWords } from "./security-ui";

/** What can open an incident and what cannot. It names each detector and says
 *  what it looks for, never the number that sets it off. */
export default function Watched() {
  const t = useTranslations("adminSecurityConsole");
  const { named } = useSecurityWords();
  const { detectors, unsourced } = getDetectionCoverage();
  const strong = (words: React.ReactNode) => <strong>{words}</strong>;

  return (
    <div className="ains-two">
      <section aria-labelledby="sec-watched">
        <SectionHead id="sec-watched" title={t("watched.title")} note={t("watched.note")} />
        <ul className="ains-list">
          {detectors.map((row) => (
            <li key={row.detector}>
              <div className="min-w-0">
                <p className="adm-title">{t.has(`detector.${row.detector}` as never) ? t(`detector.${row.detector}` as never) : row.describes}</p>
                <code className="sec-code">{row.detector}</code>
              </div>
            </li>
          ))}
        </ul>
      </section>
      <div className="ains-side">
        <section aria-labelledby="sec-why">
          <SectionHead id="sec-why" title={t("watched.why")} note={t("watched.whyNote")} />
          <div className="sec-prose">
            <p>{t.rich("watched.event", { b: strong })}</p>
            <p>{t("watched.risk")}</p>
          </div>
          <h3 className="sec-h3">{t("watched.bands")}</h3>
          <ul className="sec-bands">
            {[92, 70, 45, 20].map((score) => (
              <li key={score}>
                <Risk score={score} />
              </li>
            ))}
          </ul>
        </section>
        {unsourced.length > 0 && (
          <section aria-labelledby="sec-not">
            <SectionHead id="sec-not" title={t("watched.not")} note={t("watched.notWhy")} />
            <ul className="ains-list">
              {unsourced.map((type) => (
                <li key={type}>
                  <div className="min-w-0">
                    <p className="adm-title">{named("type", type)}</p>
                    <code className="sec-code">{type}</code>
                  </div>
                </li>
              ))}
            </ul>
          </section>
        )}
      </div>
    </div>
  );
}
