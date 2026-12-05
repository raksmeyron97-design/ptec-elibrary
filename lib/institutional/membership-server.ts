import "server-only";
// lib/institutional/membership-server.ts
// The server half of Phase 2 (Workspace identity verification): reading a
// reader's own standing, recording a membership REQUEST, and refreshing the
// recorded identity on each Google sign-in. Every read is fresh — membership
// is never put in `unstable_cache` — and every write goes through the service
// role, because 0179 revokes the table from anon and authenticated.
//
// Three rules carry the security:
//  * Identity facts come from `user.identities` (GoTrue's /user, fetched for
//    this request) and the time of the Google sign-in from VERIFIED session
//    claims (`auth.getClaims()`). Nothing is read from `user_metadata`, from
//    the request body, or from `profiles.email`.
//  * A reader can only ever create a `pending` row for THEMSELVES. Type,
//    status, validity and decision fields are never written here — they are
//    a person's decision (Phase 3).
//  * A failed read is `unavailable`, never "no membership": the two are
//    opposite statements to the reader, and the second invites a request
//    that would then collide with the row we failed to read.

import type { SupabaseClient, User } from "@supabase/supabase-js";
import { createClient, createServiceClient } from "@/lib/supabase/server";
import { googleSignInAt, readWorkspaceIdentity } from "./identity";
import type { MembershipType } from "./policy";
import { resolveStanding, type MembershipRow } from "./standing";
import type { MyMembership, RequestResult } from "./view";

export type { MyMembership, RequestResult } from "./view";

const TABLE = "institutional_memberships";
/** The columns a standing needs. Never `internal_note` or `decided_by`. */
const ROW_COLUMNS = "google_sub, status, requested_type, membership_type, valid_until, identity_verified_at, created_at";

/** When THIS session's Google sign-in happened, from verified claims; null when it was not one, or unknown. */
async function sessionGoogleSignIn(supabase: SupabaseClient, now: Date): Promise<Date | null> {
  try {
    const { data, error } = await supabase.auth.getClaims();
    if (error || !data?.claims) return null;
    return googleSignInAt(data.claims.amr, now);
  } catch {
    return null;
  }
}

type RowRead = { ok: true; row: MembershipRow | null } | { ok: false };

async function readRow(userId: string): Promise<RowRead> {
  try {
    const { data, error } = await createServiceClient()
      .from(TABLE)
      .select(ROW_COLUMNS)
      .eq("user_id", userId)
      .maybeSingle();
    if (error) {
      console.error("[institutional membership read]", error.code ?? "", error.message);
      return { ok: false };
    }
    return { ok: true, row: (data as MembershipRow | null) ?? null };
  } catch (err) {
    console.error("[institutional membership read]", err instanceof Error ? err.message : err);
    return { ok: false };
  }
}

type Observed = {
  identity: ReturnType<typeof readWorkspaceIdentity>;
  googleSignIn: Date | null;
  read: RowRead;
  now: Date;
};

async function observe(user: User): Promise<Observed> {
  const now = new Date();
  const supabase = await createClient();
  const [googleSignIn, read] = await Promise.all([sessionGoogleSignIn(supabase, now), readRow(user.id)]);
  return { identity: readWorkspaceIdentity(user.identities), googleSignIn, read, now };
}

function toView(o: Observed): MyMembership {
  if (!o.read.ok) return { state: "unavailable" };
  return {
    state: "ok",
    standing: resolveStanding({ identity: o.identity, googleSignIn: o.googleSignIn, row: o.read.row, now: o.now }),
    workspaceEmail: o.identity.state === "verified" ? o.identity.identity.email : null,
  };
}

/** The signed-in reader's own standing. `user` must come from `getUser()` for this request. */
export async function getMyMembership(user: User): Promise<MyMembership> {
  return toView(await observe(user));
}

/**
 * The viewer a book-access decision needs (lib/books/audience.ts), read FRESH
 * for this request — never cached, so suspending a member stops their next
 * PDF range request, not the next one after a cache window.
 *
 * Built for the hot path: the file route calls it on every range request of a
 * members-only book. The membership row is one indexed read; the session's
 * Google sign-in time costs a second GoTrue round-trip (`getClaims()` calls
 * `getUser()` again for an HS256 project), so it is asked for ONLY when the
 * recorded identity has gone stale and the session's own sign-in might still
 * carry the reader inside the window. An active, recently verified member
 * pays one query.
 *
 * `user` must come from `getUser()` for this request.
 */
export async function getMembershipViewer(user: User): Promise<
  { kind: "unavailable" } | { kind: "signed_in"; standing: ReturnType<typeof resolveStanding> }
> {
  const now = new Date();
  const read = await readRow(user.id);
  if (!read.ok) return { kind: "unavailable" };
  const identity = readWorkspaceIdentity(user.identities);
  const first = resolveStanding({ identity, googleSignIn: null, row: read.row, now });
  // Only these two can change with the session's proof. A non-member is
  // refused on their first request, so the extra round-trip is not paid per
  // range; an admitted member pays it only once their record has gone stale.
  if (first.kind !== "reverify" && first.kind !== "google_sign_in_required") {
    return { kind: "signed_in", standing: first };
  }
  const googleSignIn = await sessionGoogleSignIn(await createClient(), now);
  if (!googleSignIn) return { kind: "signed_in", standing: first };
  return { kind: "signed_in", standing: resolveStanding({ identity, googleSignIn, row: read.row, now }) };
}

/** One activity_events row per request attempt: ids and codes only — never an email or a name. */
async function recordRequest(userId: string, status: "success" | "denied" | "failed", code: string, requestedType: MembershipType): Promise<void> {
  try {
    const { error } = await createServiceClient().from("activity_events").insert({
      event_type: "membership",
      event_status: status,
      resource_type: "account",
      user_id: userId,
      metadata: { action: "request", requested_type: requestedType, code },
    });
    if (error && !["42P01", "PGRST205"].includes(error.code ?? "")) console.error("[institutional request audit]", error.message);
  } catch (err) {
    console.error("[institutional request audit]", err instanceof Error ? err.message : err);
  }
}

/**
 * Record the reader's request to become a member. Creates a `pending` row
 * only when their standing is `can_request` — a verified PTEC identity, a
 * Google sign-in within the window, and no row yet. Everything stored comes
 * from GoTrue; only `requestedType` comes from the reader, and it is a wish,
 * not a decision.
 */
export async function requestMembershipFor(user: User, requestedType: MembershipType): Promise<RequestResult> {
  const before = await observe(user);
  const view = toView(before);
  if (view.state === "unavailable") return { result: "unavailable" };
  if (view.standing.kind !== "can_request" || before.identity.state !== "verified" || !before.googleSignIn) {
    await recordRequest(user.id, "denied", view.standing.kind, requestedType);
    return { result: "not_eligible", membership: view };
  }

  const { identity } = before.identity;
  const { error } = await createServiceClient().from(TABLE).insert({
    user_id: user.id,
    google_sub: identity.sub,
    workspace_domain: identity.domain,
    institutional_email: identity.email,
    identity_verified_at: before.googleSignIn.toISOString(),
    requested_type: requestedType,
    status: "pending",
    source: "manual",
  });

  if (error) {
    if (error.code === "23505") {
      // Either this reader already has a row (a double press, another tab),
      // or this Google identity backs someone else's membership.
      const after = await getMyMembership(user);
      if (after.state === "ok" && after.standing.kind !== "can_request") {
        return { result: "already", membership: after };
      }
      await recordRequest(user.id, "denied", "identity_in_use", requestedType);
      return { result: "identity_in_use" };
    }
    console.error("[institutional request]", error.code ?? "", error.message);
    await recordRequest(user.id, "failed", error.code ?? "insert_failed", requestedType);
    return { result: "unavailable" };
  }

  await recordRequest(user.id, "success", "requested", requestedType);
  return { result: "requested", membership: await getMyMembership(user) };
}

/**
 * After a Google sign-in completes (the OAuth callback), move the recorded
 * identity forward: the verification time, and the address and domain Google
 * now reports for the SAME `sub`. Only an existing row of this user and this
 * identity is touched, and only forward in time; nothing is created, and a
 * row bound to a different identity is left exactly as it is (its standing
 * says `identity_mismatch` for a person to look at).
 *
 * Never throws: a sign-in must not fail because this bookkeeping did.
 */
export async function refreshMembershipIdentity(supabase: SupabaseClient, user: User): Promise<void> {
  try {
    const identity = readWorkspaceIdentity(user.identities);
    if (identity.state !== "verified") return;
    const signedIn = await sessionGoogleSignIn(supabase, new Date());
    if (!signedIn) return;
    const at = signedIn.toISOString();
    const { error } = await createServiceClient()
      .from(TABLE)
      .update({
        identity_verified_at: at,
        institutional_email: identity.identity.email,
        workspace_domain: identity.identity.domain,
      })
      .eq("user_id", user.id)
      .eq("google_sub", identity.identity.sub)
      .lt("identity_verified_at", at);
    if (error && !["42P01", "PGRST205"].includes(error.code ?? "")) {
      console.error("[institutional identity refresh]", error.code ?? "", error.message);
    }
  } catch (err) {
    console.error("[institutional identity refresh]", err instanceof Error ? err.message : err);
  }
}
