/**
 * Stops an aborted request's error from keeping other requests in memory.
 *
 * Until something reads `error.stack`, V8 keeps the raw stack frames, and each
 * frame holds the object its function was called on. Next aborts a render from
 * inside a `setImmediate` callback, so that object is Node's Immediate — which
 * still points at the Immediates that were queued next to it, and through their
 * async context at other requests' finished pages. Each of those holds an abort
 * error of its own, and so on, so finished pages were never freed.
 *
 * Reading `stack` once turns the frames into text and drops the objects. The
 * reason a caller sees is the same object as before.
 *
 * lib/polyfills/abort-stack.test.ts pins the mechanism. When its control case
 * fails, Node or V8 no longer keeps the objects and this file can go.
 */
const INSTALLED = Symbol.for("ptec.abortStackReleased");

export function installAbortStackRelease(
  proto: AbortController & { [INSTALLED]?: true } = AbortController.prototype,
): void {
  if (proto[INSTALLED]) return;
  const abort = proto.abort;
  proto.abort = function (this: AbortController, reason?: unknown) {
    abort.call(this, reason);
    // Read from the signal, so the default AbortError is covered as well.
    // Never let this step turn a successful abort into a thrown one.
    try {
      const actual: unknown = this.signal.reason;
      if (actual instanceof Error) void actual.stack;
    } catch {}
  };
  Object.defineProperty(proto, INSTALLED, { value: true });
}
