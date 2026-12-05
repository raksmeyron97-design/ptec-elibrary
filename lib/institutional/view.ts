// lib/institutional/view.ts
// What the reader's own browser is told (Institutional Book Access, Phase 2).
// Pure types, so the dashboard panel can name them without importing the
// server module.

import type { Standing } from "./standing";

/** The reader's own standing, as /api/me/institutional-membership returns it. */
export type MyMembership =
  | { state: "unavailable" }
  | {
      state: "ok";
      standing: Standing;
      /** The verified Workspace address, when there is one — the reader's own. */
      workspaceEmail: string | null;
    };

/** What pressing "Request membership" did. */
export type RequestResult =
  | { result: "requested"; membership: MyMembership }
  | { result: "already"; membership: MyMembership }
  | { result: "not_eligible"; membership: MyMembership }
  | { result: "identity_in_use" }
  | { result: "rate_limited" }
  | { result: "off" }
  | { result: "unavailable" };
