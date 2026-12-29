import { readFileSync } from "node:fs";
import { setFlagsFromString } from "node:v8";
import { runInNewContext } from "node:vm";
import { afterEach, describe, expect, it } from "vitest";
import { installAbortStackRelease } from "./abort-stack";

setFlagsFromString("--expose-gc");
const gc = runInNewContext("gc") as () => void;

const proto = AbortController.prototype;
const original = proto.abort;
const MARK = Symbol.for("ptec.abortStackReleased");

afterEach(() => {
  proto.abort = original;
  Reflect.deleteProperty(proto, MARK);
});

/** Abort inside a setImmediate callback, as Next does, and keep only the signal. */
async function abortInImmediate(reason?: () => unknown) {
  const controller = new AbortController();
  const immediate = await new Promise<WeakRef<object>>((resolve) => {
    setImmediate(function (this: unknown) {
      controller.abort(reason?.());
      resolve(new WeakRef(this as object));
    });
  });
  for (let i = 0; i < 5; i++) {
    await new Promise((r) => setTimeout(r, 5));
    gc();
  }
  return { signal: controller.signal, immediateKept: immediate.deref() !== undefined };
}

describe("abort errors release the objects in their stack", () => {
  it("control: without it, a kept signal keeps the Immediate it was aborted from", async () => {
    const { signal, immediateKept } = await abortInImmediate(() => new Error("stop"));
    expect(signal.aborted).toBe(true);
    expect(immediateKept).toBe(true);
  });

  it("with it, the Immediate is freed while the signal is still held", async () => {
    installAbortStackRelease();
    for (const reason of [() => new Error("stop"), undefined]) {
      const { signal, immediateKept } = await abortInImmediate(reason);
      expect(signal.aborted).toBe(true);
      expect(immediateKept).toBe(false);
    }
  });
});

describe("abort behaves as before", () => {
  it("keeps the caller's reason, and the default AbortError", () => {
    installAbortStackRelease();
    for (const reason of [new Error("mine"), "text", null, 0]) {
      const c = new AbortController();
      c.abort(reason);
      expect(c.signal.reason).toBe(reason);
    }
    const c = new AbortController();
    let events = 0;
    c.signal.addEventListener("abort", () => events++);
    c.abort();
    c.abort(new Error("second abort is ignored"));
    expect((c.signal.reason as DOMException).name).toBe("AbortError");
    expect(events).toBe(1);
  });

  it("leaves the error itself unchanged", () => {
    class Stop extends Error {}
    // One call site for both, so that their stacks are comparable.
    const [plain, seen] = [0, 1].map(() => new Stop("stop", { cause: "why" }));
    installAbortStackRelease();
    const c = new AbortController();
    c.abort(seen);
    expect(c.signal.reason).toBeInstanceOf(Stop);
    expect(seen.cause).toBe("why");
    expect(seen.name).toBe(plain.name);
    expect(seen.stack).toBe(plain.stack);
    expect(Object.getOwnPropertyNames(seen)).toEqual(Object.getOwnPropertyNames(plain));
    expect(() => c.signal.throwIfAborted()).toThrow(seen);
  });

  it("does not throw when an error's stack cannot be read", () => {
    installAbortStackRelease();
    const broken = Object.defineProperty(new Error("x"), "stack", {
      get() {
        throw new Error("no stack");
      },
    });
    const c = new AbortController();
    expect(() => c.abort(broken)).not.toThrow();
    expect(c.signal.reason).toBe(broken);
  });

  it("installs once", () => {
    installAbortStackRelease();
    const first = proto.abort;
    installAbortStackRelease();
    expect(proto.abort).toBe(first);
  });
});

it("is installed at server start, in the Node.js runtime only", () => {
  const source = readFileSync("instrumentation.ts", "utf8");
  const guard = source.indexOf('process.env.NEXT_RUNTIME !== "nodejs") return;');
  const install = source.indexOf("installAbortStackRelease();");
  expect(guard).toBeGreaterThan(-1);
  expect(install).toBeGreaterThan(guard);
});
