import "server-only";

/**
 * INSTITUTIONAL_ACCESS — PTEC Institutional Book Access (Workspace identity,
 * membership requests, and later the member-only book audience).
 *
 * OFF unless the value is exactly `on`, in EVERY environment. Unlike
 * CATALOG_REVIEW (lib/catalogs/review-flag.ts) development does not default
 * to on: the switch exposes a WRITE to every signed-in Google reader (a
 * membership request), so a staging or preview build must not grow one just
 * because NODE_ENV is not "production".
 *
 * Off means: the dashboard panel is not rendered, /api/me/institutional-membership
 * answers 404, the request action answers `off`, and the sign-in callback
 * does not touch the membership table.
 */
export function institutionalAccessEnabled(input: { flag?: string } = {}): boolean {
  const flag = (input.flag ?? process.env.INSTITUTIONAL_ACCESS)?.trim().toLowerCase();
  return flag === "on";
}
