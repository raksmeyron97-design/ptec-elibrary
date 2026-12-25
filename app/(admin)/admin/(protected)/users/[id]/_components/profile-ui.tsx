"use client";

/** Small parts of one reader's page. */

import { useTranslations } from "next-intl";
import type { ProfileSectionState } from "@/lib/admin/user-profile-shared";

/** Label and value. A value the reader did not supply shows a dash, with a word
 *  for screen readers: a dash alone is read out as nothing. */
export function DataRow({
  label,
  value,
  mono = false,
}: {
  label: React.ReactNode;
  value: React.ReactNode;
  mono?: boolean;
}) {
  const t = useTranslations("adminUsers.profile");
  const empty = value === null || value === undefined || value === "";
  return (
    <div>
      <dt>{label}</dt>
      <dd className={empty ? "ppl-quiet" : mono ? "ppl-code" : undefined}>
        {empty ? (
          <>
            <span aria-hidden="true">—</span>
            <span className="sr-only">{t("notProvided")}</span>
          </>
        ) : (
          value
        )}
      </dd>
    </div>
  );
}

/** "We could not read this" is a different sentence from "there is nothing
 *  here". Every section that can fail says which it is. */
export function SectionState({
  state,
  emptyMessage,
  children,
}: {
  state: ProfileSectionState;
  emptyMessage: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminUsers.profile");
  if (state === "unavailable") return <div className="af-note af-note--wait">{t("sectionUnavailable")}</div>;
  if (state === "empty") return <div className="ppl-quiet">{emptyMessage}</div>;
  return <>{children}</>;
}

/** Progress as a bar. The caller writes the number beside it. */
export function Meter({
  percent,
  label,
  tone = "brand",
}: {
  percent: number;
  label: string;
  tone?: "brand" | "success" | "warning";
}) {
  return (
    <div
      role="progressbar"
      aria-valuenow={percent}
      aria-valuemin={0}
      aria-valuemax={100}
      aria-label={label}
      className="ppl-meter"
    >
      <span data-tone={tone} style={{ width: `${percent}%` }} />
    </div>
  );
}
