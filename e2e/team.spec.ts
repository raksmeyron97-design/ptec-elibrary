import { test, expect } from "@playwright/test";

/**
 * The public Library Team page, against the seeded local stack
 * (supabase/seed.sql §10: "Library Leadership" before "Library Staff", three
 * published members).
 *
 * /about/team draws the grouped roster in components/about/PeopleRoster.tsx,
 * one page section per group. What these assert is the contract, not the
 * styling: groups in the library's order, the first one as the leadership
 * tier, a working profile link per person, and a stable `#group-<key>` anchor
 * per group so the committee page can link into it.
 */

const LEADERSHIP = "88888888-8888-4888-8888-88888888a001";
const STAFF = "88888888-8888-4888-8888-88888888a002";

test.describe("Library Team — public page", () => {
  test("renders the team grouped by section, leadership first", async ({ page }) => {
    await page.goto("/about/team");
    await expect(page.getByRole("heading", { level: 1 })).toBeVisible();

    // Each group is a page section of its own: an <h2>, and its people's
    // names as <h3>s.
    const panels = page.locator("section[data-roster-layout]");
    await expect(panels.locator("h2")).toHaveText(["Library Leadership", "Library Staff"]);
    await expect(panels.first()).toHaveAttribute("data-roster-layout", "leadership");
    await expect(panels.nth(1)).toHaveAttribute("data-roster-layout", "grid");

    // People land in their own section, in display order.
    const lead = page.getByRole("region", { name: "Library Leadership" });
    await expect(lead.getByRole("heading", { level: 3 })).toHaveCount(1);
    await expect(lead.getByRole("heading", { level: 3 })).toContainText("Head Librarian");
    const staff = page.getByRole("region", { name: "Library Staff" });
    await expect(staff.getByRole("heading", { level: 3 })).toHaveCount(2);
    await expect(staff.getByRole("heading", { level: 3 }).first()).toContainText("Content Staff");
  });

  test("exposes a #group-<key> anchor per section", async ({ page }) => {
    await page.goto(`/about/team#group-${STAFF}`);
    await expect(page.locator(`#group-${LEADERSHIP}`)).toHaveCount(1);
    const target = page.locator(`#group-${STAFF}`);
    await expect(target).toHaveCount(1);
    await expect(target).toBeInViewport();
  });

  test("each card links to the person's own profile", async ({ page }) => {
    await page.goto("/about/team");
    const links = page.getByRole("link", { name: /^View staff profile: / });
    await expect(links).toHaveCount(3);

    const first = links.first();
    await expect(first).toHaveAttribute("href", /\/about\/team\/head-librarian$/);
    await first.click();
    // Generous: under `next dev` the first visit compiles the profile route.
    await expect(page).toHaveURL(/\/about\/team\/head-librarian$/, { timeout: 30_000 });
    await expect(page.getByRole("heading", { level: 1 })).toContainText("Head Librarian");
  });

  test("publishes no personal contact detail on the roster", async ({ page }) => {
    await page.goto("/about/team");
    const roster = page.locator("section[data-roster-layout]");
    await expect(roster.getByText("+855 12 000 001")).toHaveCount(0);
    await expect(roster.locator('a[href^="tel:"], a[href^="mailto:"]')).toHaveCount(0);
  });

  test("the Khmer page leads with Khmer names and keeps the anchors", async ({ page }) => {
    await page.goto("/km/about/team");
    const lead = page.locator(`#group-${LEADERSHIP}`);
    await expect(lead.getByRole("heading", { level: 2 })).toHaveText("ថ្នាក់ដឹកនាំបណ្ណាល័យ");
    // The Khmer name is the heading; the English one sits directly under it.
    const name = lead.getByRole("heading", { level: 3 });
    await expect(name).toHaveAttribute("lang", "km");
    await expect(name).toHaveText("ប្រធានបណ្ណាល័យ");
    await expect(name.locator("xpath=following-sibling::p[1]")).toHaveAttribute("lang", "en");
    await expect(name.locator("xpath=following-sibling::p[1]")).toHaveText("Head Librarian");
  });

  test("no horizontal overflow on a phone", async ({ page }) => {
    await page.setViewportSize({ width: 390, height: 844 });
    await page.goto("/about/team");
    const overflow = await page.evaluate(
      () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
    );
    expect(overflow).toBeLessThanOrEqual(0);
  });
});
