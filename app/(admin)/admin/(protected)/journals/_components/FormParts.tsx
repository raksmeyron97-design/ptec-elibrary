"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { AlertCircle, ChevronRight } from "lucide-react";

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
    <details open={open || forceOpen} onToggle={(e) => {
        // A field that holds an error is never folded away.
        if (forceOpen) e.currentTarget.open = true;
        else setOpen(e.currentTarget.open);
      }} className="group border-t border-divider pt-2">
      <summary className={`${LINK} flex min-h-11 cursor-pointer list-none items-center gap-2 text-sm [&::-webkit-details-marker]:hidden`}>
        <ChevronRight className="h-4 w-4 shrink-0 transition-transform group-open:rotate-90 motion-reduce:transition-none" aria-hidden="true" />
        {title}
      </summary>
      <div className="adm-fold">
        <p className={MUTED}>{hint}</p>
        <div className="mt-4 space-y-5">{children}</div>
      </div>
    </details>
  );
}

/** The bar that stays in view: what state the form is in, what went wrong, and its one main button. */
export function SaveBar({
  dirty,
  status,
  error,
  children,
}: {
  dirty: boolean;
  /** Replaces the two standard sentences, for a form with more to say. */
  status?: string;
  /** Why the last save failed. Here, because the bar is on screen wherever the form is scrolled. */
  error?: React.ReactNode;
  children: React.ReactNode;
}) {
  const t = useTranslations("adminJournals");
  return (
    <div className="flex flex-wrap items-center justify-between gap-3 rounded-xl border border-divider bg-bg-surface px-4 py-3 shadow-lg">
      {error && (
        <p role="alert" className="flex basis-full items-start gap-2.5 text-sm leading-6 text-danger-text [&:lang(km)]:leading-[1.75]">
          <AlertCircle className="mt-1 h-4 w-4 shrink-0" aria-hidden="true" />
          <span className="min-w-0 break-words">{error}</span>
        </p>
      )}
      <p className="min-w-0 flex-1 basis-40 text-sm" aria-live="polite">
        {dirty ? <UnsavedPill label={status ?? t("unsaved")} /> : <span className="text-text-muted">{status ?? t("noUnsaved")}</span>}
      </p>
      <div className="ml-auto flex flex-wrap gap-2.5">{children}</div>
    </div>
  );
}
