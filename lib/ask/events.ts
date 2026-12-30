// lib/ask/events.ts
// The wire format between /api/ai (progress: true) and the assistant's page:
// one JSON object per line. Pure, shared by both ends.

import type { AIResponse } from "@/lib/ai/response";

export type AskStage = "searching" | "writing" | "checking";

export type AskEvent =
  | { type: "stage"; stage: AskStage }
  | { type: "done"; response: AIResponse; remaining: number | null }
  | { type: "error"; error: string; refunded: boolean };

function parseLine(line: string): AskEvent | null {
  if (!line.trim()) return null;
  try {
    const event = JSON.parse(line) as AskEvent;
    return event && typeof event === "object" && "type" in event ? event : null;
  } catch {
    return null;
  }
}

/** Events as they arrive. A chunk may hold half a line, or half a character. */
export async function* readAskEvents(body: ReadableStream<Uint8Array>): AsyncGenerator<AskEvent> {
  const reader = body.getReader();
  const decoder = new TextDecoder();
  let buffer = "";
  try {
    for (;;) {
      const { value, done } = await reader.read();
      buffer += done ? decoder.decode() : decoder.decode(value, { stream: true });
      const lines = buffer.split("\n");
      buffer = done ? "" : lines.pop()!;
      for (const line of lines) {
        const event = parseLine(line);
        if (event) yield event;
      }
      if (done) return;
    }
  } finally {
    reader.releaseLock();
  }
}
