"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { ChevronRight } from "lucide-react";

import { UnsavedPill } from "@/components/admin/kit/form";
import { LINK, MUTED, SECTION_TITLE } from "./styles";

/** Two fields side by side when the panel is wide enough: English and Khmer, print and online. */
export const PAIR = "grid gap-x-4 gap-y-5 @lg:grid-cols-2";

/** One part of a long form: its name and hint on the left, its fields on the right. */
export function Section({ title, hint, children }: { title: string; hint: string; children: React.ReactNode }) {
  return (
    <section className="grid gap-x-8 gap-y-4 px-5 py-6 @2xl:grid-cols-[170px_minmax(0,1fr)]">
      <div>
        <h2 className={SECTION_TITLE}>{title}</h2>
        <p className={`mt-1.5 ${MUTED}`}>{hint}</p>
      </div>
      <div className="@container min-w-0 space-y-5">{children}</div>
    </section>
  );
}

/** Fields that are rarely needed, folded away. Opens itself when one of them holds an error. */
export function Fold({
  title,
  hint,
  forceOpen = false,
  children,
}: {
  title: string;
  hint: string;
  forceOpen?: boolean;
  children: React.ReactNode;
}) {
  const [open, setOpen] = useState(false);
  return (
    <details open={open || forceOpen} onToggle={(e) => setOpen(e.currentTarget.open)} className="group border-t border-divider pt-2">
      <summary className={`${LINK} flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden`}>
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        {title}
      </summary>
      <p className={MUTED}>{hint}</p>
      <div className="mt-4 space-y-5">{children}</div>
    </details>
  );
}

/** The bar that stays in view: what state the form is in, and its one main button. */
export function SaveBar({ dirty, children }: { dirty: boolean; children: React.ReactNode }) {
  const t = useTranslations("adminJournals");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider bg-bg-surface px-4 py-3 shadow-lg">
      <p className="text-sm" aria-live="polite">
        {dirty ? <UnsavedPill label={t("unsaved")} /> : <span className="text-text-muted">{t("noUnsaved")}</span>}
      </p>
      <div className="ml-auto flex flex-wrap gap-2.5">{children}</div>
    </div>
  );
}
