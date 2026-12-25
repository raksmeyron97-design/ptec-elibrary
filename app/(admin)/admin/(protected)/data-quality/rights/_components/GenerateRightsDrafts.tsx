"use client";

import { useTransition } from "react";
import { useRouter } from "next/navigation";
import { useTranslations } from "next-intl";
import { useToast } from "@/components/admin/kit";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import { generateRightsDrafts } from "@/app/actions/book-rights";

/** Draft a basis for the next batch of books with none. Drafts decide nothing. */
export default function GenerateRightsDrafts({ pending: undrafted }: { pending: number }) {
  const t = useTranslations("adminDataQuality.rights");
  const toast = useToast();
  const router = useRouter();
  const allowed = useCan("books.rights.review");
  const [busy, startTransition] = useTransition();
  if (!allowed) return null;

  function run() {
    startTransition(async () => {
      const result = await generateRightsDrafts();
      if (result.success) {
        toast.success(t("toast.drafted", { count: result.count ?? 0, remaining: result.remaining ?? 0 }));
        router.refresh();
      } else {
        toast.error(t(`errors.${result.code}`));
      }
    });
  }

  return (
    <button
      type="button"
      onClick={run}
      disabled={busy}
      className="inline-flex min-h-11 items-center rounded-lg bg-brand px-4 font-bold disabled:opacity-50"
    >
      {busy ? t("actions.generating") : t("actions.generate", { count: undrafted })}
    </button>
  );
}
