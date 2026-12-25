"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { RefreshCw } from "lucide-react";

export default function RefreshButton() {
  const t = useTranslations("adminSecurity");
  const router = useRouter();
  const [pending, startTransition] = useTransition();
  return (
    <button type="button" className="ains-refresh" disabled={pending} onClick={() => startTransition(() => router.refresh())}>
      <RefreshCw className={pending ? "motion-safe:animate-spin" : ""} aria-hidden="true" />
      {t("refresh")}
    </button>
  );
}
