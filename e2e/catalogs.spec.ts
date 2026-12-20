import { test, expect, type Page } from "@playwright/test";
import AxeBuilder from "@axe-core/playwright";

/**
 * The Physical Library (Phase 3 catalogue redesign), against the seeded
 * catalogue in supabase/seed.sql:
 *
 *   Teaching Practice Handbook            Sok Dara        English  Education
 *   អក្សរសាស្ត្រខ្មែរសម័យទំនើប             ឡុង សុវណ្ណារ៉ា   Khmer    Khmer Literature
 *   Educational Statistics with Examples  Pich Chanthou   English  Mathematics
 *
 * Search is exercised with the app's JavaScript bundle BLOCKED: it is a GET
 * form, and a reader on a slow phone whose bundle has not arrived yet — or
 * never does — must still be able to search.
 *
 * The page's layout (docs/catalogs-redesign-assets): subject pills in the
 * hero ("Browse by subject"), the filter panel beside the results from lg
 * (an aside, "Filter the catalog"), the sort as links from lg and as a
 * select in the sticky bar below it.
 */

test.use({ contextOptions: { reducedMotion: "reduce" } });

const HANDBOOK = "Teaching Practice Handbook";
/** The filter panel is beside the results from lg; below it the filters are in a sheet. */
const DESKTOP = { width: 1280, height: 900 };
const STATS = "Educational Statistics with Examples";

async function cardTitles(page: Page): Promise<string[]> {
  // Every card links to a record page and names it in its heading; a
  // generated cover prints the title too, but not as a heading.
  return page.locator('#cat-results a[href*="/catalogs/"] h3').allInnerTexts();
}

test.describe("search before the app bundle loads", () => {
  test.beforeEach(async ({ page }) => {
    // Inline scripts still run (the streaming swap); the app never hydrates.
    await page.route(/\/_next\/static\/.*\.js/, (route) => route.abort());
  });

  test("the form submits the query and the scope as URL parameters", async ({ page }) => {
    await page.goto("/catalogs");
    await page.getByLabel("Search terms").fill("Teaching");
    await page.getByLabel("Search in").selectOption({ label: "Title" });
    await page.getByRole("button", { name: "Search", exact: true }).click();

    await expect(page).toHaveURL(/[?&]q=Teaching/);
    await expect(page).toHaveURL(/[?&]in=title/);
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([HANDBOOK]);
    // The query survives into the field it was typed in.
    await expect(page.getByLabel("Search terms")).toHaveValue("Teaching");
  });

  test("a scoped search that misses offers to search every field", async ({ page }) => {
    await page.goto("/catalogs?q=Sok+Dara&in=title");
    await expect(page.getByRole("heading", { name: "No books found" })).toBeVisible();
    await page.getByRole("link", { name: "Search all fields" }).click();
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([HANDBOOK]);
  });

  test("an empty result points to the digital library with the same query", async ({ page }) => {
    await page.goto("/catalogs?q=zzqqxxnotarealterm");
    const digital = page.getByRole("link", { name: "Search the digital library" });
    await expect(digital).toHaveAttribute("href", "/search?q=zzqqxxnotarealterm");
  });

  test("an ISBN search reaches the ISBN column only", async ({ page }) => {
    // The seed stores ISBNs hyphenated (the admin form and the importer store
    // digits, which lib/catalogs/search-scope.test.ts covers); the reader's own
    // spelling is searched too, so the hyphenated form finds this row.
    await page.goto(`/catalogs?q=${encodeURIComponent("978-9924-100-03-8")}&in=isbn`);
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([STATS]);
    // The same text is not a title.
    await page.goto(`/catalogs?q=${encodeURIComponent("978-9924-100-03-8")}&in=title`);
    await expect(page.getByRole("heading", { name: "No books found" })).toBeVisible();
  });
});

test.describe("facets", () => {
  test("subject pills carry counts and filter to what they count", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/catalogs");
    const subjects = page.getByRole("list", { name: "Browse by subject" });
    const maths = subjects.getByRole("link", { name: /^Mathematics\s*1$/ });
    await expect(maths).toBeVisible();
    await maths.click();
    await expect(page).toHaveURL(/category=Mathematics/);
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([STATS]);
    await expect(page.getByRole("list", { name: "Browse by subject" }).getByRole("link", { name: /^Mathematics/ }))
      .toHaveAttribute("aria-current", "true");
    // The panel's subject row says the same.
    await expect(page.getByRole("complementary", { name: "Filter the catalog" }).getByRole("radio", { name: /^Mathematics/ }))
      .toBeChecked();
  });

  test("language filters are disjunctive: choosing one keeps the other's count", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/catalogs");
    const panel = page.getByRole("complementary", { name: "Filter the catalog" });
    await panel.locator("label").filter({ hasText: /^Khmer\s*1$/ }).click();
    await expect(page).toHaveURL(/language=km/);
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual(["អក្សរសាស្ត្រខ្មែរសម័យទំនើប"]);
    await expect(page.getByRole("complementary", { name: "Filter the catalog" }).locator("label").filter({ hasText: /^English\s*2$/ }))
      .toBeVisible();
  });

  test("the availability switch is a switch, and filters to copies on the shelf", async ({ page }) => {
    await page.setViewportSize(DESKTOP);
    await page.goto("/catalogs");
    const toggle = page.getByRole("complementary", { name: "Filter the catalog" }).getByRole("switch", { name: /Available to borrow now/ });
    await expect(toggle).toHaveAttribute("aria-checked", "false");
    await toggle.click();
    await expect(page).toHaveURL(/availability=available/);
    await expect(page.getByRole("complementary", { name: "Filter the catalog" }).getByRole("switch", { name: /Available to borrow now/ }))
      .toHaveAttribute("aria-checked", "true");
  });

  test("on a phone the same filters open in a sheet", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/catalogs");
    await page.getByRole("button", { name: "Filters" }).click();
    const sheet = page.getByRole("dialog", { name: "Filters" });
    await sheet.locator("label").filter({ hasText: /^Khmer\s*1$/ }).click();
    await expect(page).toHaveURL(/language=km/);
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual(["អក្សរសាស្ត្រខ្មែរសម័យទំនើប"]);
    // The sheet stays open across the navigation, and the switch rides in the bar.
    await expect(page.getByRole("dialog", { name: "Filters" })).toBeVisible();
  });

  test("every sort is reachable on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/catalogs");
    const sort = page.getByRole("combobox", { name: "Sort by" });
    await expect(sort).toBeVisible();
    for (const name of ["Newest", "Title A–Z", "Available first"]) {
      await expect(sort.getByRole("option", { name })).toHaveCount(1);
    }
  });

  test("Go to page keeps the filters and lands on that page", async ({ page }) => {
    await page.goto("/catalogs?size=18&sort=title_asc");
    const field = page.getByLabel("Go to page");
    test.skip((await field.count()) === 0, "the seeded catalogue fits on one page");
    await field.fill("2");
    await page.getByRole("button", { name: "Go", exact: true }).click();
    await expect(page).toHaveURL(/[?&]page=2/);
    await expect(page).toHaveURL(/[?&]sort=title_asc/);
  });
});

test.describe("record page", () => {
  test("holdings say where, whether and which copy — its barcode (PTEC, 2026-10-04)", async ({ page }) => {
    await page.goto("/catalogs/teaching-practice-handbook");
    await expect(page.getByRole("heading", { level: 1, name: HANDBOOK })).toBeVisible();
    // The table (≥ sm) and the cards (phone) both carry them; one of them is shown.
    await expect(page.getByText("371.102 SOK").filter({ visible: true }).first()).toBeVisible();
    await expect(page.getByText("BC-000000101").filter({ visible: true }).first()).toBeVisible();
    // Its keywords, each a link to a subject search.
    await expect(page.getByRole("link", { name: "practicum", exact: true })).toHaveAttribute("href", /\/catalogs\?q=practicum&in=subject$/);
    // The breadcrumb names the listing the way the listing names itself.
    await expect(page.getByRole("navigation", { name: /breadcrumb/i }).getByRole("link", { name: "Physical Library" })).toBeVisible();
  });
});

test.describe("search by a copy's barcode and by keyword (PTEC, 2026-10-04)", () => {
  test("a copy's barcode finds its record, in any case", async ({ page }) => {
    await page.goto("/catalogs?q=BC-000000101");
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([HANDBOOK]);
    await page.goto("/catalogs?q=bc-000000101&in=barcode");
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([HANDBOOK]);
  });

  test("a keyword finds its record where only the keywords hold it", async ({ page }) => {
    // The category is "Education": under Subject only the keyword leg can match.
    await page.goto("/catalogs?q=practicum&in=subject");
    await expect.poll(() => cardTitles(page), { timeout: 60_000 }).toEqual([HANDBOOK]);
  });
});

async function expectNoViolations(page: Page) {
  const results = await new AxeBuilder({ page })
    .withTags(["wcag2a", "wcag2aa", "wcag21a", "wcag21aa"])
    .analyze();
  expect(results.violations.map((v) => `${v.id}: ${v.nodes.map((n) => n.target.join(" ")).join(", ")}`)).toEqual([]);
}

test.describe("accessibility (axe, WCAG 2.1 A/AA)", () => {
  for (const path of [
    "/catalogs",
    "/km/catalogs",
    "/catalogs?q=Teaching&in=title&category=Education",
    "/catalogs?q=zzqqxxnotarealterm",
    "/catalogs/teaching-practice-handbook",
  ]) {
    test(path, async ({ page }) => {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      await expectNoViolations(page);
    });
  }
});
