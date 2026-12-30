"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { setReportReviewed } from "@/app/actions/assistant-reports";
import { useToast } from "@/components/admin/kit";

export default function ReviewButton({ id, reviewed, question }: { id: string; reviewed: boolean; question: string }) {
  const t = useTranslations("adminAssistantReports");
  const toast = useToast();
  const router = useRouter();
  const [busy, start] = useTransition();

  const run = () =>
    start(async () => {
      const { success } = await setReportReviewed(id, !reviewed).catch(() => ({ success: false }));
      if (!success) return void toast.error(t("failed"));
      toast.success(t(reviewed ? "reopened" : "marked"));
      router.refresh();
    });

  return (
    <button type="button" className="adm-btn" disabled={busy} onClick={run} aria-label={t(reviewed ? "reopenNamed" : "markNamed", { question })}>
      {t(busy ? "saving" : reviewed ? "reopen" : "mark")}
    </button>
  );
}
