import { expect, test, type Page } from "@playwright/test";
import { jsonLdNodes } from "./utils/jsonld";

/**
 * The thesis list (thesis redesign, step 2). Runs against the seeded stack:
 * theses in two programmes, one of them without a file, and "Sok Dara" both
 * alone and as one of two authors.
 */
const list = (page: Page) => page.getByRole("region", { name: "Thesis results" });
const rows = (page: Page) => list(page).locator('h3 a[href^="/theses/"]');
const filters = (page: Page) => page.getByRole("complementary", { name: "Filters" });

test("a filter takes more than one value, and each count is the number of results", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/theses");
  const all = await rows(page).count();
  const programmes = filters(page).getByRole("group", { name: "Programme" });
  const count = async (name: string) =>
    Number((await programmes.locator("label", { hasText: name }).innerText()).match(/(\d+)\s*$/)![1]);
  const plusOne = await count("Bachelor + 1");
  const fourYears = await count("Bachelor of Education (12+4)");

  // click, not check: a tick made while the page starts is applied a moment later.
  await programmes.getByRole("checkbox", { name: "Bachelor + 1" }).click();
  await page.waitForURL(/program=bachelor_plus_1/);
  await expect(rows(page)).toHaveCount(plusOne);
  await programmes.getByRole("checkbox", { name: "Bachelor of Education" }).check();
  await page.waitForURL(/program=bachelor_plus_1&program=b_ed_12_4/);
  await expect(rows(page)).toHaveCount(plusOne + fourYears);

  await page.getByRole("link", { name: "Remove filter Programme: Bachelor of Education (12+4)" }).click();
  await expect(page).toHaveURL(/\/theses\?program=bachelor_plus_1$/);
  await expect(rows(page)).toHaveCount(plusOne);
  await page.getByRole("link", { name: "Remove filter Programme: Bachelor + 1" }).click();
  await expect(page).toHaveURL(/\/theses$/);
  await expect(rows(page)).toHaveCount(all);
});

test("a person is chosen in a searchable dropdown, wherever they stand in the author line", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/theses");
  const button = filters(page).getByRole("button", { name: "Author" });
  const search = page.getByRole("combobox", { name: "Search: Author" });
  await expect(async () => {
    await button.click();
    await expect(search).toBeVisible({ timeout: 1000 });
  }).toPass();
  await search.fill("sok dara");
  await search.press("ArrowDown");
  // While the page is still starting, the highlight can take a moment to follow the key.
  await expect(search).toHaveAttribute("aria-activedescendant", /option-0$/);
  await search.press("Enter");
  await page.waitForURL(/by=Sok\+Dara/);
  await expect(rows(page)).toHaveCount(2);
  // A link from before the redesign names a whole author line, and still does.
  await page.goto("/theses?author=Sok+Dara");
  await expect(rows(page)).toHaveCount(1);
  await expect(page.getByRole("link", { name: "Remove filter Author: Sok Dara" })).toBeVisible();
});

test("an old grid link shows the list, and a row offers Save and nothing else", async ({ page }) => {
  await page.goto("/theses?view=grid&program=bachelor_plus_1&sort=views");
  expect(await rows(page).count()).toBeGreaterThan(0);
  const row = list(page).locator("ol > li").first();
  await expect(row.getByRole("button")).toHaveCount(1);
  await expect(row.getByRole("button", { name: "Save" })).toBeVisible();
  await expect(row.getByRole("link")).toHaveCount(1);
});

test("the search box keeps the filters, and says so when nothing matches", async ({ page }) => {
  await page.goto("/theses?program=bachelor_plus_1");
  const box = page.getByRole("searchbox", { name: "Search theses" });
  await box.fill("zzz no such thesis");
  await box.press("Enter");
  await page.waitForURL(/[?&]q=/);
  expect(new URL(page.url()).searchParams.get("program")).toBe("bachelor_plus_1");
  await expect(rows(page)).toHaveCount(0);
  await expect(page.getByText("No theses found", { exact: true })).toBeVisible();
  await list(page).getByRole("link", { name: "Show all theses" }).click();
  await expect(page).toHaveURL(/\/theses$/);
  expect(await rows(page).count()).toBeGreaterThan(0);
});

test("the Khmer page has no English labels in its rows or filters", async ({ page }) => {
  await page.setViewportSize({ width: 1280, height: 900 });
  await page.goto("/km/theses");
  await expect(page.getByRole("heading", { level: 1 })).toHaveText("និក្ខេបបទ និងការស្រាវជ្រាវ");
  await expect(page.getByRole("complementary", { name: "តម្រង" })).toContainText("មហាវិទ្យាល័យ / ជំនាញ");
  await expect(page.locator("ol > li").getByText(/^(Advisor|Saved?\b|\d+ (view|download))/)).toHaveCount(0);
});

test("only the plain list is for search engines", async ({ page }) => {
  await page.goto("/theses");
  await expect(page.getByRole("heading", { level: 1 })).toHaveCount(1);
  await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
  await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", /\/theses$/);
  expect((await jsonLdNodes(page)).some((n) => n["@type"] === "CollectionPage")).toBe(true);
  for (const variant of ["view=grid", "pdf=1", "by=Sok+Dara", "cohort=3&cohort=4", "author=Sok+Dara", "sort=title"]) {
    await page.goto(`/theses?${variant}`);
    await expect(page.locator('meta[name="robots"]').first(), variant).toHaveAttribute("content", /noindex, ?follow/);
    expect((await jsonLdNodes(page)).some((n) => n["@type"] === "CollectionPage"), variant).toBe(false);
  }
});

test("on a phone the filters open above the list, and close back to their button", async ({ page }) => {
  await page.setViewportSize({ width: 375, height: 800 });
  await page.goto("/theses");
  const button = page.getByRole("button", { name: /^Filters/ });
  const panel = filters(page);
  await expect(panel).toBeHidden();
  await expect(async () => {
    await button.click();
    await expect(panel).toBeVisible({ timeout: 1000 });
  }).toPass();
  await panel.getByRole("checkbox", { name: "PDF in the library" }).check();
  await page.waitForURL(/pdf=1/);
  await panel.getByRole("button", { name: /^Show \d+ thes/ }).click();
  await expect(panel).toBeHidden();
  await expect(button).toBeFocused();
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });
  test("the filters are a form that can be sent, and it keeps a chosen person", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/theses?by=Sok+Dara");
    const programmes = filters(page).getByRole("group", { name: "Programme" });
    await programmes.getByRole("checkbox", { name: "Bachelor + 1" }).check();
    await filters(page).getByRole("button", { name: "Apply filters" }).click();
    await page.waitForURL(/program=/);
    const params = new URL(page.url()).searchParams;
    expect(params.getAll("program")).toEqual(["bachelor_plus_1"]);
    expect(params.getAll("by")).toEqual(["Sok Dara"]);
    await expect(rows(page)).toHaveCount(1);
  });
});
