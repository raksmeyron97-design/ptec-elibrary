import { describe, expect, it } from "vitest";
import { readAskEvents, type AskEvent } from "./events";

const read = async (chunks: Uint8Array[]) => {
  const out: AskEvent[] = [];
  const body = new ReadableStream<Uint8Array>({ start: (c) => { chunks.forEach((x) => c.enqueue(x)); c.close(); } });
  for await (const e of readAskEvents(body)) out.push(e);
  return out;
};
const bytes = (s: string) => new TextEncoder().encode(s);

describe("readAskEvents", () => {
  it("survives chunks that split a line and a Khmer letter", async () => {
    const all = bytes('{"type":"stage","stage":"searching"}\n{"type":"error","error":"ខុស","refunded":true}');
    const single = [...all].map((b) => new Uint8Array([b]));
    expect(await read(single)).toEqual([
      { type: "stage", stage: "searching" },
      { type: "error", error: "ខុស", refunded: true },
    ]);
  });

  it("skips blank and broken lines", async () => {
    expect(await read([bytes('\n{oops\n"text"\n{"type":"stage","stage":"writing"}\n')])).toEqual([{ type: "stage", stage: "writing" }]);
  });
});
