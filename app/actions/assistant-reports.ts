"use server";

// Closing (or reopening) a reported assistant answer (0197). The reading half
// is lib/admin/assistant-reports.ts.

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/admin/route-guard";
import { changedRow } from "@/lib/db/changed-row";
import { logAdminAction } from "@/app/actions/audit";

export async function setReportReviewed(id: string, reviewed: boolean): Promise<{ success: boolean }> {
  try {
    const { supabase, user } = await requireAction("insights.assistantResolve");
    if (typeof id !== "string" || typeof reviewed !== "boolean") return { success: false };
    const result = changedRow(
      await supabase
        .from("ai_answer_reports")
        .update({
          status: reviewed ? "resolved" : "open",
          reviewed_by: reviewed ? user.id : null,
          reviewed_at: reviewed ? new Date().toISOString() : null,
        })
        .eq("id", id)
        .select("id"),
    );
    if (!result.ok) return { success: false };
    // The id only: the question is a reader's own words and stays in its table.
    await logAdminAction(user.id, reviewed ? "assistant_report.reviewed" : "assistant_report.reopened", "ai_answer_reports", id);
    revalidatePath("/admin/assistant-reports");
    return { success: true };
  } catch {
    return { success: false };
  }
}
