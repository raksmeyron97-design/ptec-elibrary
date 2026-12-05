"use server";
// A reader asks to become a PTEC institutional member (Institutional Book
// Access, Phase 2). The only input is the TYPE they ask for; who they are and
// which Workspace identity backs the request come from the verified session
// (lib/institutional/membership-server.ts). The request creates a `pending`
// row and nothing else — approval is a person's decision (Phase 3).

import { getSessionUser } from "@/lib/auth/session";
import { rateLimit } from "@/lib/rate-limit";
import { ratePolicy } from "@/lib/rate-limit-policy";
import { logSecurityEvent } from "@/lib/security-log";
import { institutionalAccessEnabled } from "@/lib/institutional/flag";
import { requestMembershipFor } from "@/lib/institutional/membership-server";
import type { RequestResult } from "@/lib/institutional/view";
import { isMembershipType } from "@/lib/institutional/policy";

export async function requestInstitutionalMembership(requestedType: string): Promise<RequestResult> {
  if (!institutionalAccessEnabled()) return { result: "off" };
  if (!isMembershipType(requestedType)) return { result: "unavailable" };
  const user = await getSessionUser();
  if (!user) return { result: "unavailable" };

  const { limit, windowMs } = ratePolicy("membershipRequest");
  if (!(await rateLimit(`membership-request:${user.id}`, limit, windowMs)).success) {
    logSecurityEvent({ type: "rate_limited", where: "requestInstitutionalMembership", userId: user.id });
    return { result: "rate_limited" };
  }
  return requestMembershipFor(user, requestedType);
}
