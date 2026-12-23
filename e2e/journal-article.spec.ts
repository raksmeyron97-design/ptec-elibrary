import { readFileSync } from "node:fs";
import { expect, test, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * The journal article page (docs/JOURNAL-ARTICLE-UX-AUDIT.md).
 *
 * Runs against the seeded stack (supabase/seed.sql §11), whose five published
 * articles cover every access state:
 *
 *   first-posting-graduates-longitudinal   downloadable; figures, tables, references, FAQ
 *   khmer-literacy-assessment-framework    read online only, librarian's reason
 *   from-what-chemistry-can-do-…           third-party rights: read, never download
 *   assessment-literacy-scoping-review     no file at all
 *
 * Both projects run it: the desktop left column and the phone dock each have a test
 * that skips on the other viewport.
 */
const FLAGSHIP = "/journals/articles/first-posting-graduates-longitudinal";
const READ_ONLY = "/journals/articles/khmer-literacy-assessment-framework";
const RIGHTS = "/journals/articles/from-what-chemistry-can-do-to-what-chemists-should-do";
const NO_FILE = "/journals/articles/assessment-literacy-scoping-review";

test.use({ contextOptions: { reducedMotion: "reduce" } });

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await settle(page);
}

/**
 * Wait for the page to stop moving before interacting with it.
 *
 * `AnnouncementBanner` renders nothing until it has hydrated and read its
 * dismissal list from localStorage, then appears — so roughly a second after
 * the h1 is visible the whole document drops by the banner's height. Measured
 * at 44 px on this article. A control the harness pressed before the shift
 * gets its pointerdown and its mouseup on two different elements, so no click
 * is produced at all and the assertion fails on something that works perfectly
 * for a person.
 *
 * This waits for the document height to hold still rather than for the banner
 * specifically: a reader with it dismissed never gets one, and the next piece
 * of late chrome should not need a second helper. The shift itself is a real
 * (pre-existing, site-wide) defect — it is not this suite's to fix, and it is
 * not this suite's to be broken by either.
 */
async function settle(page: Page) {
  await page.waitForFunction(
    () => {
      const w = window as unknown as { __settleH?: number; __settleN?: number };
      const h = document.documentElement.scrollHeight;
      if (w.__settleH !== h) {
        w.__settleH = h;
        w.__settleN = 0;
        return false;
      }
      w.__settleN = (w.__settleN ?? 0) + 1;
      // Stillness alone is not enough: before the banner mounts the page is
      // perfectly still, so a short window resolves on the calm BEFORE the
      // shift rather than after it. The floor is measured — the drop landed
      // between 600 ms and 1200 ms after the h1 on every run.
      return w.__settleN >= 8 && performance.now() >= 2_000;
    },
    undefined,
    { timeout: 20_000, polling: 100 },
  );
}

const isPhone = (page: Page) => (page.viewportSize()?.width ?? 1280) < 1024;

test.describe("journal article: header", () => {
  test("answers what, who, where, DOI and how — in that order", async ({ page }) => {
    await open(page, FLAGSHIP);
    const order = await page.evaluate(() => {
      const top = (el: Element | null) => (el ? el.getBoundingClientRect().top + window.scrollY : -1);
      // The breadcrumb now names (and links) the journal and the issue; the
      // masthead no longer repeats them (articles redesign).
      const trail = document.querySelector('nav[aria-label="Breadcrumb"]')!;
      const inTrail = (t: string) => [...trail.querySelectorAll("a")].find((e) => e.textContent?.trim() === t) ?? null;
      return {
        // On a phone the trail is one step back, and the journal is beside the type.
        journal: top(
          innerWidth < 1024
            ? document.querySelector('#publication-masthead a[href="/journals/cambodian-journal-of-teacher-education"]')
            : inTrail("Cambodian Journal of Teacher Education"),
        ),
        title: top(document.querySelector("h1")),
        authors: top(document.querySelector('ul[aria-label="Authors"]')),
        doi: top(document.querySelector('a[href="https://doi.org/10.5281/zenodo.9000001"]')),
        actions: top(document.getElementById("article-actions")),
        abstract: top(document.getElementById("abstract")),
      };
    });
    // The main button sits under the title on a phone. On a laptop it is in the
    // left column, beside the title and above the abstract (redesign step 2).
    const sequence = isPhone(page)
      ? [order.journal, order.title, order.authors, order.doi, order.actions, order.abstract]
      : [order.journal, order.title, order.authors, order.doi, order.abstract];
    expect(sequence.every((y) => y >= 0)).toBe(true);
    expect(order.actions).toBeGreaterThan(order.journal);
    expect(order.actions).toBeLessThan(order.abstract);
    expect([...sequence].sort((a, b) => a - b)).toEqual(sequence);
    // The point of the compact masthead: before, it was 928 px tall and the
    // abstract began below a laptop's fold.
    const masthead = await page.locator("#publication-masthead").boundingBox();
    if (!isPhone(page)) expect(masthead!.height).toBeLessThan(520);
    await expect(page.locator("#publication-masthead").getByRole("link", { name: "Back to issue" })).toHaveCount(0);
  });

  test("one h1, then h2 sections — no skipped level", async ({ page }) => {
    await open(page, FLAGSHIP);
    const levels = await page.locator("main h1, main h2, main h3").evaluateAll((els) =>
      els.filter((e) => e.getClientRects().length > 0 || e.classList.contains("sr-only")).map((e) => Number(e.tagName[1])),
    );
    expect(levels.filter((l) => l === 1)).toHaveLength(1);
    for (let i = 1; i < levels.length; i++) expect(levels[i] - levels[i - 1]).toBeLessThanOrEqual(1);
  });

  test("the DOI resolves at doi.org and the journal chain links to real pages", async ({ page }) => {
    await open(page, FLAGSHIP);
    // Once in the header, once in Details: the same address both times.
    const dois = page.getByRole("link", { name: /10\.5281\/zenodo\.9000001/ });
    await expect(dois).toHaveCount(2);
    await expect(page.locator("#details").getByRole("link", { name: /zenodo/ })).toHaveAttribute(
      "href",
      "https://doi.org/10.5281/zenodo.9000001",
    );
    await expect(dois.first()).toHaveAttribute(
      "href",
      "https://doi.org/10.5281/zenodo.9000001",
    );
    // The issue is a crumb now — linked, with its year.
    const issue = page.getByRole("navigation", { name: "Breadcrumb" }).getByRole("link", { name: /Vol\. 7, No\. 2/ });
    await expect(issue).toHaveAttribute("href", "/journals/cambodian-journal-of-teacher-education/issues/vol-7-issue-2");
    const res = await page.request.get((await issue.getAttribute("href"))!, { maxRedirects: 0 });
    expect(res.status()).toBe(200);
  });
});

test("journal article: an author whose profile is hidden keeps the credit, not the profile", async ({ page }) => {
  // The seed's Meas Sokhom: is_published = false.
  const html = await (await page.request.get(FLAGSHIP)).text();
  expect(html).toContain("Meas Sokhom");
  expect(html).toContain("Royal University of Phnom Penh");
  // Not on the page, and not in the data sent with it.
  expect(html).not.toContain("This biography must NOT appear");
  expect(html).not.toContain("Research Supervisor");
  // The published co-authors are unaffected.
  expect(html).toContain("Lecturer in Educational Foundations");
});

test.describe("journal article: actions follow the access decision", () => {
  test("downloadable: Read + PDF, and the PDF goes through the counted route", async ({ page }) => {
    await open(page, FLAGSHIP);
    const actions = page.locator("#article-actions");
    await expect(actions.getByRole("link", { name: "Read article" })).toBeVisible();
    await expect(actions.getByRole("link", { name: "Download PDF" })).toHaveAttribute(
      "href",
      "/api/publications/first-posting-graduates-longitudinal/file?download=1",
    );
    // No control anywhere on the page links the storage object itself.
    expect(await page.locator('a[href*="publications/seed/"]').count()).toBe(0);
  });

  test("read online only: no PDF anywhere, and the librarian's reason is stated", async ({ page }) => {
    await open(page, READ_ONLY);
    await expect(page.locator("#article-actions").getByRole("link", { name: "Read article" })).toBeVisible();
    expect(await page.locator('a[href$="?download=1"]').count()).toBe(0);
    await expect(page.getByRole("note")).toContainText("under ministry review");
    // …and the server agrees with the page.
    const res = await page.request.get("/api/publications/khmer-literacy-assessment-framework/file?download=1", { maxRedirects: 0 });
    expect(res.status()).toBe(403);
  });

  test("third-party rights: readable, never downloadable", async ({ page }) => {
    await open(page, RIGHTS);
    await expect(page.locator("#article-actions").getByRole("link", { name: "Read article" })).toBeVisible();
    expect(await page.locator('a[href$="?download=1"]').count()).toBe(0);
  });

  test("citation-only (no PDF, has a DOI): the primary action is the publisher", async ({ page }) => {
    // Decision 2026-10-02: the library indexes articles; one it does not hold
    // links to the publisher rather than reading as a record with nothing in it.
    await open(page, NO_FILE);
    const actions = page.locator("#article-actions");
    await expect(actions.getByRole("link", { name: "Read article" })).toHaveCount(0);
    await expect(actions.getByRole("link", { name: /Read at the publisher/ })).toHaveAttribute(
      "href",
      "https://doi.org/10.5281/zenodo.9000005",
    );
    expect(await page.locator('a[href$="?download=1"]').count()).toBe(0);
    await expect(page.getByRole("note")).toContainText("publisher's site");
    await expect(page.locator("#fulltext")).toHaveCount(0);
  });
});

test.describe("journal article: navigation", () => {
  test("every 'On this page' entry lands on a section that exists", async ({ page }) => {
    await open(page, FLAGSHIP);
    const nav = page.getByRole("navigation", { name: "On this page" });
    const hrefs = await nav.getByRole("link").evaluateAll((as) =>
      as.map((a) => a.getAttribute("href")).filter((h): h is string => !!h && h.startsWith("#") && h !== "#publication-masthead"),
    );
    expect(hrefs.length).toBeGreaterThanOrEqual(4);
    for (const href of hrefs) await expect(page.locator(href)).toHaveCount(1);
    // The flagship has figures and references; an article without them has
    // no entry for them (NO_FILE has neither).
    await open(page, NO_FILE);
    const bare = page.getByRole("navigation", { name: "On this page" });
    await expect(bare.getByRole("link", { name: "Figures" })).toHaveCount(0);
    await expect(bare.getByRole("link", { name: "Tables" })).toHaveCount(0);
    await expect(bare.getByRole("link", { name: "References" })).toHaveCount(0);
  });

  test("desktop: the rail stays in view while reading", async ({ page }) => {
    test.skip(isPhone(page), "the rail is a desktop surface");
    await open(page, FLAGSHIP);
    const rail = page.getByRole("navigation", { name: "On this page" });
    // The real interaction: follow the rail's own link.
    await rail.getByRole("link", { name: "References" }).click();
    await expect(page).toHaveURL(/#references$/);
    await expect(rail).toBeInViewport();
    await expect(rail.getByRole("link", { name: "References" })).toHaveAttribute("aria-current", "location");
  });

  test("phone: no sideways scroll, and the action dock appears only after the header", async ({ page }) => {
    test.skip(!isPhone(page), "the dock is a phone surface");
    await open(page, FLAGSHIP);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    // CSS, not a role query: while hidden the dock is inert, so its buttons
    // are (correctly) absent from the accessibility tree.
    const dock = page.locator('.glass-surface--strong:has([aria-label="Ask about this article"])');
    await expect(dock).toHaveAttribute("aria-hidden", "true");
    await page.locator("#references").scrollIntoViewIfNeeded();
    await expect(dock).toHaveAttribute("aria-hidden", "false");
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(dock).toHaveAttribute("aria-hidden", "true");
  });
});

test.describe("journal article: cite", () => {
  test("Cite leads to every format on the page, by keyboard too", async ({ page }) => {
    await open(page, FLAGSHIP);
    const cite = page.locator("#article-actions").getByRole("link", { name: "Cite", exact: true });
    await expect(cite).toHaveCount(1);
    await cite.click();
    await expect(page).toHaveURL(/#cite$/);
    const panel = page.locator("#cite");
    await expect(panel.getByRole("heading", { name: "Cite this article" })).toBeInViewport();
    for (const f of ["APA", "MLA", "Chicago", "IEEE", "BibTeX", "RIS"]) {
      await expect(panel.getByRole("tab", { name: f })).toHaveCount(1);
    }
    await panel.getByRole("tab", { name: "APA" }).focus();
    await page.keyboard.press("End");
    await page.keyboard.press("ArrowLeft");
    await expect(panel.getByRole("tab", { name: "BibTeX" })).toHaveAttribute("aria-selected", "true");
    await expect(panel.locator("pre")).toContainText("@article");
    await expect(panel.getByRole("button", { name: "Copy citation" })).toBeVisible();
  });
});

test.describe("journal article: references and figures", () => {
  test("a number in the abstract opens the reference by keyboard, and Escape returns focus", async ({ page }) => {
    await open(page, FLAGSHIP);
    const number = page.locator("#abstract-panel-en a[data-reference]").nth(1);
    await number.focus();
    await page.keyboard.press("Enter");
    const box = page.getByRole("dialog", { name: "Reference 2" });
    await expect(box).toBeFocused();
    await expect(box).toBeInViewport({ ratio: 1 });
    await expect(box).toContainText("The impact of induction");
    await expect(box.getByRole("link", { name: /Open DOI/ })).toHaveAttribute("href", "https://doi.org/10.3102/0034654311403323");
    await expect(box.getByRole("link", { name: /Google Scholar/ })).toHaveAttribute("href", /^https:\/\/scholar\.google\.com\/scholar\?q=/);
    await page.keyboard.press("Escape");
    await expect(box).toBeHidden();
    await expect(number).toBeFocused();
    // The address did not change: nothing jumped.
    expect(new URL(page.url()).hash).toBe("");
    await number.click();
    await page.getByRole("dialog").getByRole("link", { name: "Show in the list" }).click();
    await expect(page.locator("#references li").nth(1)).toBeInViewport();
  });

  test("a figure opens full size and gives focus back", async ({ page }) => {
    await open(page, FLAGSHIP);
    const button = page.locator("#figures").getByRole("button", { name: /View full size/ }).first();
    await button.click();
    const dialog = page.locator("dialog[data-article-media]");
    await expect(dialog).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
  });
});

test.describe("journal article: tables", () => {
  test("a table is a real table: column and row headings, caption, notes and source", async ({ page }) => {
    await open(page, FLAGSHIP);
    const table = page.locator("#tables").getByRole("table").first();
    await expect(table).toHaveAccessibleName(/^Table 1\. Graduates observed/);
    await expect(table.getByRole("columnheader")).toHaveCount(5);
    await expect(table.getByRole("rowheader")).toHaveCount(3);
    await expect(table.getByRole("row", { name: /^Rural/ }).getByRole("cell")).toHaveText(["27", "88", "79", "90%"]);
    await expect(page.locator("#tables figure").first()).toContainText("Source: PTEC Longitudinal Study, 2025");
  });

  test("the CSV holds the same cells, readable by a spreadsheet", async ({ page }) => {
    await open(page, FLAGSHIP);
    const download = page.waitForEvent("download");
    await page.locator("#tables").getByRole("button", { name: /^Download CSV ?: Table 2$/ }).click();
    const file = await download;
    expect(file.suggestedFilename()).toBe("first-posting-graduates-longitudinal-table-2.csv");
    const text = readFileSync(await file.path(), "utf8");
    expect(text.startsWith("\uFEFF,Questioning,Group work,")).toBe(true);
    expect(text).toContain("\r\nWaves 1–2,-0.42,-0.37,");
  });

  test("full size by keyboard: steps between figures and tables, and gives focus back", async ({ page }) => {
    await open(page, FLAGSHIP);
    const button = page.locator("#tables").getByRole("button", { name: /^View full size ?: Table 1$/ });
    await button.focus();
    await page.keyboard.press("Enter");
    const dialog = page.locator("dialog[data-article-media]");
    await expect(dialog).toHaveAccessibleName(/^Table 1\./);
    await dialog.getByRole("button", { name: /^Previous: Figure/ }).click();
    await expect(dialog).toHaveAccessibleName(/^Figure 3\./);
    await page.keyboard.press("ArrowRight");
    await expect(dialog).toHaveAccessibleName(/^Table 1\./);
    await page.keyboard.press("ArrowRight");
    await expect(dialog).toHaveAccessibleName(/^Table 2\./);
    // The last one: there is no next, and focus is still inside.
    await expect(dialog.getByRole("button", { name: /^Next:/ })).toHaveCount(0);
    expect(await dialog.evaluate((d) => d.contains(document.activeElement))).toBe(true);
    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(button).toBeFocused();
  });

  test("a wide table scrolls in its own frame, never the page", async ({ page }) => {
    await open(page, FLAGSHIP);
    const overflow = await page.evaluate(() => document.documentElement.scrollWidth - document.documentElement.clientWidth);
    expect(overflow).toBeLessThanOrEqual(0);
    test.skip(!isPhone(page), "the seed table fits a desktop page");
    const frame = page.locator("#tables").getByRole("region", { name: /^Table 2\./ });
    await frame.focus();
    await page.keyboard.press("ArrowRight");
    await expect.poll(() => frame.evaluate((el) => el.scrollLeft)).toBeGreaterThan(0);
  });
});

test.describe("journal article: without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("a number still links to its entry in the reference list", async ({ page }) => {
    await page.goto(FLAGSHIP);
    const number = page.locator("#abstract-panel-en a[data-reference]").first();
    const href = (await number.getAttribute("href"))!;
    expect(href).toMatch(/^#reference-/);
    await number.click();
    await expect(page.locator(href)).toBeInViewport();
  });
});

test.describe("journal article: locales and accessibility", () => {
  test("Khmer: the page is translated, the English title keeps its own language", async ({ page }) => {
    await open(page, `/km${FLAGSHIP}`);
    // The trail is translated: whole from `lg`, one step back on a phone.
    const trail = page.locator("main nav").first();
    await expect(trail.locator("a", { hasText: /^ទស្សនាវដ្ដី$/ })).toHaveAttribute("href", "/km/journals");
    await expect(trail.getByRole("link", { name: "ភាគ 7 លេខ 2 (2025)" })).toBeVisible();
    await expect(page.getByRole("heading", { level: 1 })).toHaveAttribute("lang", "en");
    await expect(page.locator("#article-actions").getByRole("link", { name: "ដកស្រង់", exact: true })).toBeVisible();
  });

  test("each utility is drawn once, wherever the width puts it", async ({ page }) => {
    await open(page, FLAGSHIP);
    // One panel, in the left column or under the title. Rendering two would
    // give a screen reader four "Share" buttons on one article.
    for (const name of ["Save", "Share"]) {
      await expect(page.getByRole("button", { name, exact: true })).toHaveCount(1);
    }
    await expect(page.locator("main").getByRole("link", { name: "Read article" }).first()).toBeVisible();
    await expect(page.locator("#article-actions").getByRole("link", { name: "Cite", exact: true })).toHaveCount(1);
  });

  test("no WCAG A/AA violations on the article", async ({ page }) => {
    await open(page, FLAGSHIP);
    const results = await new AxeBuilder({ page })
      .include("main")
      .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa", "wcag22aa"])
      .analyze();
    expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
  });
});
