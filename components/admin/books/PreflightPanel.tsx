"use client";

import { useTranslations } from "next-intl";
import { AlertTriangle, Check, Loader2, X } from "lucide-react";
import { ContextPanel } from "@/components/admin/kit/form";
import type { PreflightReport, PreflightTone } from "@/lib/books/upload-preflight";

/**
 * The "ready to upload" summary. Presentation only — every rule it displays is
 * decided by lib/books/upload-preflight.ts, which is unit-tested.
 *
 * It reads as a checklist rather than a score, because a librarian's next
 * action has to be obvious from it: a red line names the one thing preventing
 * the save, and an amber line names something they may knowingly accept.
 */

const TONE_ICON: Record<PreflightTone, typeof Check> = {
  pass: Check,
  warn: AlertTriangle,
  fail: X,
  pending: Loader2,
};

export default function PreflightPanel({ report }: { report: PreflightReport }) {
  const t = useTranslations("adminUpload.preflight");

  const heading = report.blocked
    ? t("heading.blocked")
    : report.ready
      ? t("heading.ready")
      : t("heading.pending");

  return (
    <ContextPanel
      title={heading}
      hint={report.warnings > 0 ? t("subWithWarnings", { count: report.warnings }) : t("sub")}
    >
      <ul className="bkf-checks">
        {report.checks.map((check) => {
          const Icon = TONE_ICON[check.tone];
          return (
            <li key={`${check.id}-${check.messageKey}`} data-tone={check.tone}>
              <Icon
                strokeWidth={2.5}
                className={check.tone === "pending" ? "animate-spin motion-reduce:animate-none" : undefined}
                aria-hidden="true"
              />
              <span>{t(`check.${check.messageKey}` as "check.pdf.ready", check.values)}</span>
            </li>
          );
        })}
      </ul>
    </ContextPanel>
  );
}
