import { describe, expect, it } from "vitest";
import { resolveFollowUp } from "./follow-up";
import { MAX_ANSWER_TURN_CHARS, validateMessages, type InboundMessage } from "./guardrails";

const talk = (...questions: string[]): InboundMessage[] =>
  questions.flatMap((text, i) =>
    i < questions.length - 1
      ? [{ role: "user" as const, text }, { role: "model" as const, text: "An answer." }]
      : [{ role: "user" as const, text }],
  );

describe("resolveFollowUp", () => {
  it.each([
    "What is formative assessment?",
    "Tell me more",
    "Find books about how it feels to teach",
    "តើអ្វីជាការវាយតម្លៃ?",
  ])("leaves a single question exactly as written: %s", (q) => {
    expect(resolveFollowUp(talk(q))).toEqual({ kind: "none", text: q });
  });

  it.each(["Answer in Khmer", "in Khmer please", "Can you say that in Khmer?", "translate it to Khmer", "ឆ្លើយជាភាសាខ្មែរ"])(
    "re-asks the previous question in Khmer: %s",
    (q) => {
      expect(resolveFollowUp(talk("What is formative assessment?", q))).toEqual({
        kind: "language",
        text: "What is formative assessment?",
        locale: "km",
      });
    },
  );

  it("re-asks the previous question in English", () => {
    expect(resolveFollowUp(talk("តើអ្វីជាការវាយតម្លៃ?", "ឆ្លើយជាភាសាអង់គ្លេស"))).toMatchObject({ kind: "language", locale: "en" });
    expect(resolveFollowUp(talk("តើអ្វីជាការវាយតម្លៃ?", "Answer in English"))).toMatchObject({ kind: "language", locale: "en" });
  });

  it("does not read a question about teaching in Khmer as a language switch", () => {
    const q = "How do I teach reading in Khmer?";
    expect(resolveFollowUp(talk("What is phonics?", q)).kind).not.toBe("language");
  });

  it.each(["Tell me more", "explain more", "Can you explain that in more detail?", "ពន្យល់បន្ថែម"])("goes deeper on: %s", (q) => {
    expect(resolveFollowUp(talk("What is formative assessment?", q))).toMatchObject({
      kind: "more",
      text: "What is formative assessment?",
    });
  });

  it("swaps the subject of the previous question", () => {
    expect(resolveFollowUp(talk("What is formative assessment?", "What about summative assessment?")).text).toBe(
      "What is summative assessment?",
    );
    expect(resolveFollowUp(talk("តើអ្វីជាការវាយតម្លៃ?", "ចុះការបង្រៀនវិញ?")).text).toContain("ការបង្រៀន");
  });

  it("resolves a pronoun against the previous subject", () => {
    expect(resolveFollowUp(talk("What is formative assessment?", "Why does it matter for teachers?")).text).toBe(
      "Why does formative assessment matter for teachers?",
    );
  });

  it("reads through a follow-up that is itself a follow-up", () => {
    expect(resolveFollowUp(talk("What is formative assessment?", "Tell me more", "What about summative assessment?")).text).toBe(
      "What is summative assessment?",
    );
  });

  it.each([
    "What does this book say about inclusion?",
    "Is it possible to borrow a book for two weeks?",
    "Which methods that help pupils are described?",
    "វាយតម្លៃសិស្សដូចម្តេច?",
  ])("does not rewrite a question that stands on its own: %s", (q) => {
    expect(resolveFollowUp(talk("What is formative assessment?", q))).toEqual({ kind: "none", text: q });
  });
});

describe("validateMessages with a real conversation", () => {
  it("accepts a second question after a long answer", () => {
    const result = validateMessages([
      { role: "user", text: "What is formative assessment?" },
      { role: "model", text: "a".repeat(5_000) },
      { role: "user", text: "Tell me more" },
    ]);
    expect(result.ok).toBe(true);
    if (result.ok) expect(result.messages[1].text).toHaveLength(MAX_ANSWER_TURN_CHARS);
  });

  it("still refuses a question over the limit", () => {
    expect(validateMessages([{ role: "user", text: "a".repeat(501) }]).ok).toBe(false);
  });
});
