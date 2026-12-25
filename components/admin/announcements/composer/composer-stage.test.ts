import { describe, expect, it } from "vitest";
import { STATUS_TABS, tabFor } from "@/lib/admin/announcements/shared";
import { stageOf } from "./composer-stage";

describe("announcement addresses", () => {
  it("still open the right step for the names of the former five steps", () => {
    expect(["content", "channels", "audience", "schedule", "review", undefined].map(stageOf)).toEqual([
      "message", "readers", "readers", "send", "send", "message",
    ]);
  });
  it("lead every status of a tab back to that tab", () => {
    for (const [tab, statuses] of Object.entries(STATUS_TABS)) for (const status of statuses) expect(tabFor(status)).toBe(tab);
  });
});
