// e2e/ai-research.spec.ts
//
// The research loop, in a browser: ask a question about the book in front of
// you, get an answer whose sources name a page, open that page, copy the
// citation, keep the source.
//
// Every one of these was unreachable by any test before this spec. CI has no
// Gemini key, so the assistant's model path threw `unavailable` on every
// request; AI_MOCK_PROVIDER (lib/ai/mock-model.ts) supplies a deterministic
// model that answers only from the evidence it was handed, so what these
// assertions actually verify is the retrieval, the grounding and the wiring —
// not a model's prose.
//
// The seeded book has five pages of text (supabase/seed.sql §13) with
// distinctive phrases; the page numbers asserted here are those page numbers.

import { test, expect, type Locator, type Page } from "@playwright/test";
import { signInThrowawayAdmin } from "./utils/admin";
import { installSeededReaderSession } from "./utils/auth";

const BOOK = "/books/foundations-of-education";

/**
 * Ask one question and return the answer.
 *
 * It waits for an ANSWER rather than for particular words: answers come in two
 * languages and several shapes, and an error card also ends the wait, so a
 * quota or cooldown message fails with its own text on screen instead of a
 * bare timeout.
 */
async function ask(page: Page, question: string): Promise<Locator> {
  const answers = page.getByTestId("ask-answer");
  const before = await answers.count();
  const input = page.locator("[data-ask-input]");
  if (!(await input.isVisible())) await page.getByRole("button", { name: /ask the library assistant/i }).click();
  await expect(input).toBeVisible();
  await input.fill(question);
  await page.getByRole("button", { name: "Ask", exact: true }).click();
  await expect(page.locator(".asst-error").or(answers.nth(before))).toBeVisible({ timeout: 45_000 });
  await expect(answers).toHaveCount(before + 1);
  return answers.last();
}

const openPage = (page: Page, number: number) =>
  page.getByTestId("ask-sources").getByRole("button", { name: new RegExp(`p\\. ${number}\\b`) }).first().click();

test.describe("research assistant", () => {
  test.beforeEach(async ({ page }) => {
    await installSeededReaderSession(page);
  });

  test("answers from the book in front of you, and shows the page it used", async ({ page }) => {
    await page.goto(BOOK);
    const answer = await ask(page, "What does it say about formative assessment?");
    await expect(answer).toContainText(/formative assessment/i);

    // p. 12 carries the formative-assessment passage in the seed; any other
    // page would mean retrieval and grounding stopped agreeing.
    await openPage(page, 12);
    const source = page.getByRole("region", { name: "Source page" });
    await expect(source.locator("mark")).toContainText(/formative assessment/i);
    await expect(source.getByRole("link", { name: "Open page 12 in the reader" })).toHaveAttribute(
      "href",
      /\/books\/foundations-of-education\?page=12/,
    );
    await source.getByRole("button", { name: "Close the source page" }).click();
    await expect(source).toHaveCount(0);
    await expect(answer).toBeVisible();
  });

  test("a source can be copied as a citation and kept", async ({ page }) => {
    await page.context().grantPermissions(["clipboard-read", "clipboard-write"]);
    await page.goto(BOOK);
    await ask(page, "What does it say about classroom management?");
    await page.getByTestId("ask-sources").getByRole("button").first().click();

    await page.getByRole("button", { name: "Copy citation" }).click();
    await expect(page.getByRole("button", { name: "Citation copied" })).toBeVisible();
    await page.getByRole("button", { name: "Save to research" }).click();
    await expect(page.getByRole("button", { name: "Saved", exact: true })).toBeVisible();

    // The saved source reaches the reader's collections, which is the point of
    // saving it. reading_list_items (0136) is what carries the page number.
    await page.goto("/dashboard?tab=lists#library");
    await expect(page.getByText(/my research/i).first()).toBeVisible({ timeout: 20_000 });
  });

  test("says this book does not answer, and offers the whole library", async ({ page }) => {
    await page.goto(BOOK);
    const answer = await ask(page, "What does it say about zebrafish cardiac regeneration protocols?");
    await expect(answer).toContainText("The pages I can read in this document don’t answer that");
    await expect(page.getByTestId("ask-sources")).toHaveCount(0);

    await answer.getByRole("button", { name: "Search the whole library" }).click();
    await expect(page.getByTestId("ask-answer")).toHaveCount(2, { timeout: 45_000 });
    await expect(page.getByRole("button", { name: "Whole library", exact: true })).toHaveAttribute("aria-pressed", "true");
  });

  test("answers a Khmer question and still cites the English source", async ({ page }) => {
    await page.goto(BOOK);
    await ask(page, "តើសៀវភៅនេះនិយាយអ្វីអំពី assessment?");
    // The question is Khmer; the document is English. The source must be the
    // real English record, never a translated or invented title.
    await page.getByTestId("ask-sources").getByRole("button").first().click();
    await expect(page.locator(".asst-reader__work")).toContainText("Foundations of Education");
  });

  test("a citation request is answered from catalogue metadata", async ({ page }) => {
    await page.goto(BOOK);
    const answer = await ask(page, "Cite this in APA");
    // Assembled by lib/citations from the record's own fields, no model.
    await expect(answer).toContainText(/APA reference for/i);
    await expect(answer).toContainText(/Foundations of Education/);
    await expect(answer).toContainText(/2023/);
  });

  test("the full page keeps the question, finds it again and can delete it", async ({ page, isMobile }) => {
    await page.goto(BOOK);
    await ask(page, "What does it say about formative assessment?");
    await page.getByRole("link", { name: "Open full page" }).click();
    await expect(page).toHaveURL(/\/assistant\?c=/);
    await expect(page.getByRole("heading", { level: 1, name: "Library Assistant" })).toBeVisible();
    await page.reload();
    await expect(page.getByTestId("ask-answer")).toHaveCount(1);

    if (isMobile) await page.getByRole("button", { name: "Show your questions" }).click();
    const history = page.getByRole("complementary", { name: "Your questions" });
    await history.getByRole("searchbox").fill("nothing like this");
    await expect(history.getByText("No questions match.")).toBeVisible();
    await history.getByRole("searchbox").fill("formative");
    await history.getByRole("button", { name: /^Delete: What does it say/ }).click();
    await page.getByRole("button", { name: "Undo" }).click();
    await expect(history.getByRole("button", { name: /^Delete: What does it say/ })).toHaveCount(1);
  });
});

test("a reported answer reaches library staff, who can close it", async ({ page, browser, isMobile }) => {
  test.skip(isMobile, "one pass is enough: the reader's half is the same markup");
  const subject = "How does formative assessment help a teacher?";
  await installSeededReaderSession(page);
  await page.goto(BOOK);
  const answer = await ask(page, subject);
  await answer.getByRole("button", { name: "Not correct" }).click();
  await answer.getByRole("button", { name: "The page doesn’t say this" }).click();
  await expect(page.getByText("Thank you. Library staff will review this answer.")).toBeVisible();

  const staff = await browser.newPage();
  const admin = await signInThrowawayAdmin(staff);
  test.skip(!admin, "needs the local stack's service key");
  try {
    await staff.goto("/admin/assistant-reports");
    const report = staff.getByRole("article", { name: subject }).first();
    const waiting = await staff.getByRole("article", { name: subject }).count();
    await expect(report).toContainText("The page doesn’t say this");
    await expect(report.getByRole("link", { name: /page 12$/ })).toHaveAttribute("href", /\?page=12/);
    await staff.getByRole("button", { name: `Mark as reviewed: ${subject}` }).first().click();
    await expect(staff.getByRole("article", { name: subject })).toHaveCount(waiting - 1);
    await staff.goto("/admin/assistant-reports?status=resolved");
    await expect(staff.getByRole("article", { name: subject }).first()).toBeVisible();
  } finally {
    // Closing a report is audited, and an account with audit rows cannot be
    // deleted: the throwaway administrator then stays in this local database.
    await admin!.remove().catch(() => {});
    await staff.close();
  }
});
