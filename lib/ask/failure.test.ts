import { describe, expect, it } from "vitest";
import { classifyAskFailure, historyForRequest, HISTORY_TURNS } from "./failure";
import { ERROR_STATUS, type AIErrorCode } from "@/lib/ai/response";
import en from "@/messages/en.json";
import km from "@/messages/km.json";

describe("classifyAskFailure", () => {
  it("gives every error code the route can send its own outcome", () => {
    const seen = new Set<string>();
    for (const code of Object.keys(ERROR_STATUS) as AIErrorCode[]) {
      const f = classifyAskFailure({ status: ERROR_STATUS[code], body: { error: code } });
      // db_error and unavailable are the same thing to a reader.
      seen.add(f.kind);
      expect(f.kind).not.toBe("server");
    }
    expect(seen.size).toBe(Object.keys(ERROR_STATUS).length - 1);
  });

  it("tells the route's own refusal apart from a proxy or crash page", () => {
    expect(classifyAskFailure({ status: 503, body: { error: "unavailable" } })).toMatchObject({
      kind: "unavailable",
      ref: "503 unavailable",
    });
    // Cloudflare's 502/524 pages are HTML, so the body did not parse.
    expect(classifyAskFailure({ status: 502, body: null })).toMatchObject({ kind: "server", ref: "502" });
    expect(classifyAskFailure({ status: 500, body: null })).toMatchObject({ kind: "server", ref: "500" });
  });

  it("names a duplicate and a rejected message instead of calling them a failure", () => {
    expect(classifyAskFailure({ status: 400, body: { error: "duplicate" } }).message).toBe("errorDuplicate");
    expect(classifyAskFailure({ status: 400, body: { error: "bad_request" } }).message).toBe("errorBadRequest");
  });

  it("reports a lost connection and an unreadable answer separately", () => {
    expect(classifyAskFailure({ network: true }).kind).toBe("network");
    expect(classifyAskFailure({ malformed: true, status: 200 })).toMatchObject({ kind: "server", ref: "200 bad response" });
  });

  it("has a message in both languages for every outcome", () => {
    const inputs = [
      ...(Object.keys(ERROR_STATUS) as AIErrorCode[]).map((c) => ({ status: ERROR_STATUS[c], body: { error: c } })),
      { status: 502, body: null },
      { network: true as const },
      { malformed: true as const, status: 200 },
    ];
    for (const input of inputs) {
      const { message } = classifyAskFailure(input);
      expect((en.ask as Record<string, string>)[message], message).toBeTruthy();
      expect((km.ask as Record<string, string>)[message], message).toBeTruthy();
    }
    expect(en.ask.errorRef).toContain("{ref}");
    expect(km.ask.errorRef).toContain("{ref}");
  });
});

describe("historyForRequest", () => {
  it("drops a failed exchange so retyping the question is not a duplicate", () => {
    const q = "How we find books for teaching in grade 5?";
    const history = historyForRequest(
      [
        { role: "user", text: q },
        { role: "assistant", text: "The assistant is temporarily unavailable.", isError: true },
      ],
      q,
    );
    expect(history).toEqual([{ role: "user", text: q }]);
  });

  it("never sends the widget's own error text to the model", () => {
    const history = historyForRequest(
      [
        { role: "user", text: "books on fractions" },
        { role: "assistant", text: "Here are three." },
        { role: "user", text: "and decimals" },
        { role: "assistant", text: "Couldn't reach the library.", isError: true },
      ],
      "and percentages",
    );
    expect(history.map((m) => m.text)).toEqual(["books on fractions", "Here are three.", "and percentages"]);
    expect(history.map((m) => m.role)).toEqual(["user", "model", "user"]);
  });

  it("keeps only the last turns the route accepts", () => {
    const many = Array.from({ length: 20 }, (_, i) => ({
      role: (i % 2 ? "assistant" : "user") as "user" | "assistant",
      text: `t${i}`,
    }));
    const history = historyForRequest(many, "next");
    expect(history).toHaveLength(HISTORY_TURNS);
    expect(history.at(-1)).toEqual({ role: "user", text: "next" });
  });
});
