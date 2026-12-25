"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";

/** Looks for duplicates again. Two people can work through the queue at once,
 *  and a book retired in another tab stays on this screen until then. */
export default function RefreshButton() {
  const t = useTranslations("adminDuplicates");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  return (
    <button type="button" className="adm-btn border-divider" onClick={() => startTransition(() => router.refresh())} disabled={pending}>
      <RefreshCw className={pending ? "motion-safe:animate-spin" : undefined} aria-hidden="true" />
      {pending ? t("refreshing") : t("refresh")}
    </button>
  );
}
