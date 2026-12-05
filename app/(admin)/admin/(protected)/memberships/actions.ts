"use server";
// app/admin/memberships/actions.ts
// Decisions on one PTEC institutional membership (Institutional Book Access,
// Phase 3; docs/INSTITUTIONAL-ACCESS.md): approve, reject, suspend, reactivate,
// renew, reopen.
//
// What this writes: one `institutional_memberships` row's status, type, term,
// decision and staff note — by compare-and-set on the version the librarian
// saw — and one admin_audit_log row per decision. What it never writes: the
// identity columns (google_sub, institutional_email, workspace_domain,
// identity_verified_at), which only GoTrue's verified claims may set (Phase 2);
// and no row is ever inserted or deleted here.

import { revalidatePath } from "next/cache";
import { requireAction } from "@/lib/admin/route-guard";
import { logAdminAction } from "@/app/actions/audit";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { loadDecisionRow, writeDecision, MEMBERSHIPS_TABLE } from "@/lib/admin/memberships-server";
import {
  isMembershipAction,
  planDecision,
  type DecisionRefusal,
  type MembershipAction,
  type MembershipStatus,
} from "@/lib/institutional/decision";

export type DecideMembershipInput = {
  userId: string;
  action: MembershipAction;
  /** The version the page showed. A row that has moved since is refused, never overwritten. */
  expectedVersion: number;
  type?: string | null;
  /** `YYYY-MM-DD`; empty for the default term. */
  validUntil?: string | null;
  /** Omit to keep the stored note; an empty string clears it. */
  note?: string | null;
};

export type DecideMembershipResult =
  | { ok: true; status: MembershipStatus; version: number }
  | {
      ok: false;
      error: DecisionRefusal | "stale" | "not_found" | "invalid" | "disabled" | "failed";
      /** Present on `stale`: what the row holds now, so the page can offer a reload. */
      version?: number;
    };

const UUID = /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i;
const optionalString = (v: unknown) => v === undefined || v === null || typeof v === "string";

export async function decideMembership(input: DecideMembershipInput): Promise<DecideMembershipResult> {
  if (!institutionalAccessEnabled()) return { ok: false, error: "disabled" };
  const { supabase, userId: actorId } = await requireAction("memberships.decide");

  const { userId, action, expectedVersion } = input ?? ({} as DecideMembershipInput);
  if (typeof userId !== "string" || !UUID.test(userId)) return { ok: false, error: "invalid" };
  if (!isMembershipAction(action)) return { ok: false, error: "invalid" };
  if (!Number.isInteger(expectedVersion) || expectedVersion < 1) return { ok: false, error: "invalid" };
  if (!optionalString(input.type) || !optionalString(input.validUntil) || !optionalString(input.note)) {
    return { ok: false, error: "invalid" };
  }

  const read = await loadDecisionRow(supabase, userId);
  if (!read.ok) return { ok: false, error: "failed" };
  if (!read.row) return { ok: false, error: "not_found" };
  if (read.row.version !== expectedVersion) return { ok: false, error: "stale", version: read.row.version };

  const plan = planDecision({
    action,
    row: read.row,
    actorId,
    now: new Date(),
    type: input.type,
    validUntil: input.validUntil,
    note: input.note,
  });
  if (!plan.ok) return { ok: false, error: plan.reason };

  const written = await writeDecision(supabase, userId, expectedVersion, plan.patch);
  if (!written.ok) return { ok: false, error: written.reason };

  // Who, what, from where to where — never the note's text, the address or a name.
  await logAdminAction(actorId, `membership.${action}`, MEMBERSHIPS_TABLE, userId, {
    from: plan.from,
    to: plan.to,
    requestedType: read.row.requested_type,
    ...(plan.type ? { type: plan.type } : {}),
    ...(plan.validUntil ? { validUntil: plan.validUntil } : {}),
    ...("internal_note" in plan.patch ? { noteChanged: true } : {}),
  });

  revalidatePath("/admin/memberships");
  return { ok: true, status: plan.to, version: written.version };
}
