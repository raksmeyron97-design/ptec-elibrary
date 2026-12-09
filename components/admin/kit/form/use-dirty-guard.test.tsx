// @vitest-environment jsdom
import { describe, expect, it } from "vitest";
import { renderHook } from "@testing-library/react";
import { useDirtyGuard } from "./use-dirty-guard";

function fireBeforeUnload(): Event {
  const event = new Event("beforeunload", { cancelable: true });
  window.dispatchEvent(event);
  return event;
}

describe("useDirtyGuard", () => {
  it("asks the browser to confirm only while active", () => {
    const { rerender, unmount } = renderHook(({ active }) => useDirtyGuard(active), {
      initialProps: { active: false },
    });
    expect(fireBeforeUnload().defaultPrevented).toBe(false);

    rerender({ active: true });
    expect(fireBeforeUnload().defaultPrevented).toBe(true);

    rerender({ active: false });
    expect(fireBeforeUnload().defaultPrevented).toBe(false);

    rerender({ active: true });
    unmount();
    expect(fireBeforeUnload().defaultPrevented).toBe(false);
  });
});
