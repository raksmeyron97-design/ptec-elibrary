"use client";

import { useTranslations } from "next-intl";
import "./styles";

export type ReviewTone = "blocking" | "warning" | "recommendation";

export type ReviewFinding = {
  /** Stable key — a rule code, not the message, so wording can change freely. */
  id: string;
  message: string;
  /** Where the reader is sent to fix it. Omit for a finding with no single home. */
  onNavigate?: () => void;
  /** Short label for the destination, e.g. "Basic info". */
  navigateLabel?: string;
};

/** Colour of the rule and the words. The heading says which is which. */
const NOTE: Record<ReviewTone, string> = {
  blocking: "af-note--bad",
  warning: "af-note--wait",
  recommendation: "",
};

const ORDER: ReviewTone[] = ["blocking", "warning", "recommendation"];

/**
 * Mission control for a Review tab: one verdict, up to three lists, every finding
 * with a link to the field that resolves it.
 *
 * Shared across forms because the shape of the question is identical everywhere
 * — "can this go live, and if not, what exactly is in the way" — while the rules
 * behind it are per-resource. Callers pass findings already grouped; nothing here
 * knows what a publication or a thesis is.
 *
 * The verdict banner is the point. The old panel opened with three collapsed
 * groups and left the reader to add up whether they were clear to publish; the
 * one thing they came to this tab to learn was the one thing it did not say.
 */
export default function ReviewDashboard({
  findings,
  verdictReady,
  readyTitle,
  readyBody,
  blockedTitle,
  children,
}: {
  findings: Record<ReviewTone, ReviewFinding[]>;
  /** True when nothing blocks publishing. Server re-validates regardless. */
  verdictReady: boolean;
  readyTitle: string;
  readyBody: string;
  blockedTitle: string;
  /** Publish controls, rendered under the lists. */
  children?: React.ReactNode;
}) {
  const t = useTranslations("adminForm.review");
  const total = ORDER.reduce((sum, tone) => sum + findings[tone].length, 0);

  return (
    <div className="af-fields">
      <div
        role="status"
        aria-live="polite"
        className={`af-note ${verdictReady ? "af-note--ok" : "af-note--bad"}`}
      >
        <p className="af-note-title">{verdictReady ? readyTitle : blockedTitle}</p>
        <p>{verdictReady ? readyBody : t("blockedCount", { count: findings.blocking.length })}</p>
      </div>

      {total === 0 ? (
        <p className="adm-meta">{t("clear")}</p>
      ) : (
        ORDER.map((tone) =>
          findings[tone].length === 0 ? null : (
            <section key={tone}>
              <h3 className="af-h">
                {t(`${tone}.title`)} · {findings[tone].length}
              </h3>
              <p className="af-sub">{t(`${tone}.intro`)}</p>
              <ul className={`af-note mt-3 ${NOTE[tone]}`}>
                {findings[tone].map((item) => (
                  <li key={item.id} className="flex flex-wrap items-baseline justify-between gap-x-6 py-1.5">
                    <span className="min-w-0">{item.message}</span>
                    {item.onNavigate && (
                      <button type="button" onClick={item.onNavigate} className="adm-link">
                        {item.navigateLabel ?? t("open")}
                      </button>
                    )}
                  </li>
                ))}
              </ul>
            </section>
          ),
        )
      )}

      {children}
    </div>
  );
}
