"use client";

// The words /admin/logs shares between its table and the open event. Styles:
// app/admin-security.css, with the shared parts of admin-insights.css.

import type { ReactNode } from "react";
import type { ActivityEvent, EventStatus } from "@/lib/admin/activity-log-shared";
import "@/app/admin-insights.css";
import "@/app/admin-security.css";

/**
 * Status to colour. `authorized` is not the green of success, and that is
 * deliberate: the system knows the request was authorized and delivery
 * started, not that a file arrived.
 */
const STATUS_TONE: Record<EventStatus, string> = {
  authorized: "go",
  success: "ok",
  denied: "wait",
  failed: "bad",
};

export function StatusWord({ status, children }: { status: EventStatus; children: ReactNode }) {
  return <span className={`adm-word adm-word--${STATUS_TONE[status] ?? "plain"}`}>{children}</span>;
}

/** The three charted measures. */
export const SERIES = {
  views: "var(--ptec-series-views)",
  downloads: "var(--ptec-series-downloads)",
  security: "var(--ptec-danger)",
} as const;

/**
 * Human verb for a row, derived from the (type, status) pair rather than shown
 * as the raw `eventType`. "Download / denied" across two columns makes an
 * administrator assemble the sentence; "Blocked" states it.
 */
export function actionKey(e: Pick<ActivityEvent, "eventType" | "eventStatus" | "circulationAction">): string {
  if (e.eventType === "download") {
    if (e.eventStatus === "denied") return "blocked";
    if (e.eventStatus === "failed") return "failed";
    return "downloaded";
  }
  if (e.eventType === "view") return "viewed";
  if (e.eventType === "circulation") {
    // Koha Phase 10: a renewal, or a hold placed or cancelled. A row with no
    // recorded action predates holds, so it is a renewal.
    const a = e.circulationAction ?? "renew";
    if (a === "hold_place") return e.eventStatus === "success" ? "holdPlaced" : e.eventStatus === "denied" ? "holdRefused" : "holdFailed";
    if (a === "hold_cancel" || a === "hold_cancel_request") {
      if (e.eventStatus === "success") return a === "hold_cancel" ? "holdCancelled" : "holdCancelRequested";
      return e.eventStatus === "denied" ? "holdCancelRefused" : "holdCancelFailed";
    }
    if (e.eventStatus === "success") return "renewed";
    return e.eventStatus === "denied" ? "renewalRefused" : "renewalFailed";
  }
  if (e.eventType === "admin") return "admin";
  if (e.eventType === "security") return "security";
  return "account";
}
