"use client";

import { useEffect, useRef } from "react";
import { useTranslations } from "next-intl";

const STEPS = ["isbn", "details", "copies"] as const;
export type AddStep = (typeof STEPS)[number];

/** Where the librarian is: ISBN, details, copies. Shown in the page's band. */
export default function AddSteps({ at }: { at: AddStep }) {
  const t = useTranslations("adminCatalog.form.steps");
  const now = STEPS.indexOf(at);
  const listRef = useRef<HTMLOListElement>(null);

  // Each step is a new page to its reader: start at its top, and tell a screen
  // reader where it is. The ISBN box takes the focus of the first step itself.
  useEffect(() => {
    if (at === "isbn") return;
    listRef.current?.focus({ preventScroll: true });
    listRef.current?.closest(".adm-main")?.scrollTo({ top: 0 });
  }, [at]);

  return (
    <ol ref={listRef} tabIndex={-1} className="ccf-steps" aria-label={t("label")}>
      {STEPS.map((step, i) => (
        <li key={step} aria-current={i === now ? "step" : undefined} data-done={i < now ? "" : undefined}>
          <span aria-hidden="true">{i < now ? "✓" : i + 1}</span>
          {t(step)}
        </li>
      ))}
    </ol>
  );
}
