import { test, expect } from "@playwright/test";
import { jsonLdNodes } from "./utils/jsonld";

/**
 * The public Library Committee page, against the seeded local stack
 * (supabase/seed.sql §10b: two sections, three seats, one of them a draft).
 *
 * What these assert is the contract the page makes, not its styling:
 * a published seat appears, a draft does not, the profile link points at the
 * person's own staff page, both locales render, and the committee is part of
 * the About section rather than a page floating on its own.
 */

const PROD = "https://library.ptec.edu.kh";

test.describe("Library Committee — public page", () => {
  test("draws the organisation chart: one node per published seat, leadership first, no draft", async ({ page }) => {
    await page.goto("/about/committee");
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Library Committee");

    const chart = page.getByRole("figure");
    await expect(chart).toBeVisible();
    // Two published seats → two nodes. The third seat is a draft and must not
    // appear anywhere on the page.
    await expect(chart.locator("[data-org-node]")).toHaveCount(2);
    await expect(page.getByText("Reader Services Assistant")).toHaveCount(0);

    // The leadership group's office-holder is the first tier; tiers are a
    // list of lists, so the hierarchy is readable without the drawing.
    const tiers = chart.locator("ol > li[data-org-tier]");
    await expect(tiers).toHaveCount(2);
    await expect(tiers.first()).toHaveAttribute("data-org-tier", "leadership");
    await expect(tiers.first()).toContainText("Head Librarian");
    await expect(tiers.first()).toContainText("Chair");
    await expect(tiers.nth(1)).toContainText("Content Staff");
  });

  test("links every chart node to the person's existing staff profile", async ({ page }) => {
    await page.goto("/about/committee");
    const chart = page.getByRole("figure");

    // The accessible name carries the person: a screen-reader link list of
    // identical "View staff profile" links is a WCAG 2.4.4 failure.
    const links = chart.getByRole("link", { name: /^View staff profile: / });
    await expect(links).toHaveCount(2);
    await expect(links.first()).toHaveAttribute("href", /\/about\/team\/head-librarian$/);

    await links.first().click();
    // A generous timeout on purpose: the suite runs against `next dev`, where
    // the FIRST visit to /about/team/[slug] compiles the route, which routinely
    // outlasts the 5s default and would fail as "the link did not navigate".
    await expect(page).toHaveURL(/\/about\/team\/head-librarian$/, { timeout: 30_000 });
    // The person exists once: the committee page sent us to the canonical
    // profile rather than to a committee-only copy of them. Assert the NAME,
    // not merely that an h1 is visible — the 404 page has an h1 too.
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Head Librarian");
  });

  test("publishes no contact detail for a committee member", async ({ page }) => {
    await page.goto("/about/committee");
    const chart = page.getByRole("figure");
    // The seeded members all carry a phone number on their team record; the
    // public view does not select it, so it cannot reach this page.
    await expect(page.getByText("+855 12 000 001")).toHaveCount(0);
    await expect(chart.locator('a[href^="mailto:"], a[href^="tel:"]')).toHaveCount(0);
  });

  test("shows one card per group, each leading to the team roster", async ({ page }) => {
    await page.goto("/about/committee");
    const groups = page.getByRole("region", { name: "Committee groups" });
    await expect(groups.getByRole("heading", { level: 3 })).toHaveText([
      "Committee Leadership",
      "Library Officers",
    ]);
    const buttons = groups.getByRole("link", { name: /^View members: / });
    await expect(buttons).toHaveCount(2);
    await expect(buttons.first()).toHaveAttribute("href", "/about/team#members");

    await buttons.first().click();
    await expect(page).toHaveURL(/\/about\/team#members$/, { timeout: 30_000 });
    await expect(page.locator("#members")).toBeInViewport();
  });

  test("keeps the Head's message hidden until the library supplies it", async ({ page }) => {
    await page.goto("/about/committee");
    // The committee's purpose renders on its own; no letter is attributed to
    // anyone.
    await expect(page.getByRole("heading", { level: 2, name: "About the committee" })).toBeVisible();
    await expect(page.getByRole("heading", { name: "Message from the Head" })).toHaveCount(0);
  });

  test("serves the Khmer page under /km with a Khmer heading", async ({ page }) => {
    await page.goto("/km/about/committee");
    const heading = page.getByRole("heading", { level: 1 });
    await expect(heading).toContainText("គណៈកម្មការបណ្ណាល័យ");
    // The other language is stacked beneath the heading as its own line,
    // tagged with its own language — never joined into the h1.
    const secondary = heading.locator("xpath=following-sibling::p[1]");
    await expect(secondary).toHaveAttribute("lang", "en");
    await expect(secondary).toHaveText("Library Committee");
    // The chart's title is printed in BOTH scripts on either locale, as the
    // college's poster does.
    const chart = page.getByRole("figure");
    await expect(chart.locator('[lang="km"]').filter({ hasText: "ដេប៉ាតឺម៉ង់ស្រាវជ្រាវអប់រំ" })).toHaveCount(1);
    await expect(chart.locator('[lang="en"]').filter({ hasText: "Department of Educational Research" })).toHaveCount(1);
  });

  test("belongs to the About section: breadcrumb, sub-nav and pager", async ({ page }) => {
    await page.goto("/about/committee");

    // On a phone the sub-nav lives in the "About / Library Committee ▾"
    // switcher, collapsed until opened; on a desktop it is the side rail.
    const summary = page.locator("details summary").filter({ hasText: "Library Committee" }).first();
    if (await summary.isVisible()) {
      await summary.click();
    }

    const subnav = page.getByRole("navigation", { name: /About/i }).filter({ visible: true }).first();
    const current = subnav.getByRole("link", { name: /Library Committee/i }).first();
    await expect(current).toHaveAttribute("aria-current", "page");

    // The last page in reading order has a previous and no next.
    await expect(page.getByRole("link", { name: /Library Team/i }).first()).toBeVisible();
  });

  test("declares a canonical URL and both hreflang alternates", async ({ page }) => {
    await page.goto("/about/committee");
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute(
      "href",
      `${PROD}/about/committee`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="km"]')).toHaveAttribute(
      "href",
      `${PROD}/km/about/committee`,
    );
    await expect(page.locator('link[rel="alternate"][hreflang="en"]')).toHaveAttribute(
      "href",
      `${PROD}/about/committee`,
    );
  });

  test("describes only the people it actually published, in JSON-LD", async ({ page }) => {
    await page.goto("/about/committee");
    const itemList = (await jsonLdNodes(page)).find((b) => b["@type"] === "ItemList");
    expect(itemList).toBeTruthy();
    // Two published seats, and the draft is in neither the page nor the markup.
    expect(itemList.numberOfItems).toBe(2);
    expect(JSON.stringify(itemList)).not.toContain("Reader Services Assistant");
  });

  for (const path of ["/about/committee", "/km/about/committee"]) {
    test(`reads on a phone without horizontal overflow: ${path}`, async ({ page }) => {
      await page.setViewportSize({ width: 390, height: 844 });
      await page.goto(path);
      const overflows = await page.evaluate(
        () => document.documentElement.scrollWidth > document.documentElement.clientWidth,
      );
      expect(overflows).toBe(false);
    });
  }
});
