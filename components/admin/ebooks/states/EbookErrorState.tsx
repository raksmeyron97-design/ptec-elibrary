"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { AlertTriangle, RotateCcw } from "lucide-react";

/** The list could not be read: not "no books yet" and not "nothing matches",
 *  so this is the one state that offers to try again. */
export default function EbookErrorState() {
  const router = useRouter();
  const t = useTranslations("adminEbooks.states");
  const [pending, startTransition] = useTransition();

  return (
    <div role="alert" className="ebk-failed">
      <AlertTriangle aria-hidden="true" />
      <p className="adm-title">{t("loadFailedTitle")}</p>
      <p>{t("loadFailedBody")}</p>
      <button type="button" className="adm-btn" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
        <RotateCcw aria-hidden="true" />
        {t("retry")}
      </button>
    </div>
  );
}
