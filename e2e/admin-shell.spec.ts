import { test, expect } from "@playwright/test";
import { signInThrowawayAdmin } from "./utils/admin";

/**
 * The admin shell, signed in: what an administrator does with the sidebar and
 * the top bar all day. Which entries a role may see is unit-tested in
 * lib/admin/access-policy.test.ts; this is about the controls working.
 */

/** The dev server may still be compiling a page the first time it is opened. */
const FIRST_OPEN = { timeout: 20_000 };

test.describe("admin shell", () => {
  let admin: Awaited<ReturnType<typeof signInThrowawayAdmin>> = null;

  test.beforeEach(async ({ page }) => {
    admin = await signInThrowawayAdmin(page);
    test.skip(!admin, "needs the local Supabase stack");
    await page.goto("/admin/users");
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Users");
  });
  test.afterEach(async () => {
    await admin?.remove();
  });

  test("sidebar and top bar on a computer", async ({ page, isMobile }) => {
    test.skip(isMobile, "desktop layout");
    const side = page.getByRole("complementary", { name: "Admin navigation" });
    const trail = page.getByRole("navigation", { name: "Breadcrumb" });

    await expect(side.locator('[aria-current="page"]')).toHaveText("Users");
    await expect(trail).toHaveText("AdministrationUsers");

    await test.step("a closed group keeps its links out of reach until it opens", async () => {
      const books = side.getByRole("button", { name: "Books" });
      await expect(books).toHaveAttribute("aria-expanded", "false");
      await books.focus();
      await page.keyboard.press("Tab");
      await expect(side.getByRole("button", { name: "Content" })).toBeFocused();
      await books.click();
      await expect(side.getByRole("link", { name: "Review Queue" })).toBeVisible();
    });

    await test.step("Create opens, Escape closes it and gives focus back", async () => {
      const create = page.getByRole("banner").getByRole("button", { name: "Create" });
      await create.click();
      await expect(page.getByRole("link", { name: "Book copy" })).toHaveAttribute("href", "/admin/catalogs/add");
      await page.keyboard.press("Escape");
      await expect(page.getByRole("link", { name: "Book copy" })).toHaveCount(0);
      await expect(create).toBeFocused();
    });

    await test.step("folded, a group opens beside the icons and still navigates", async () => {
      await page.getByRole("button", { name: "Collapse sidebar" }).click();
      await side.getByRole("button", { name: "Books" }).hover();
      await side.getByRole("link", { name: "Review Queue" }).click();
      await expect(page).toHaveURL(/\/admin\/review$/, FIRST_OPEN);
      await page.reload();
      await expect(page.getByRole("button", { name: "Expand sidebar" })).toBeVisible();
    });
  });

  test("the menu on a phone", async ({ page, isMobile }) => {
    test.skip(!isMobile, "phone layout");
    const open = page.getByRole("button", { name: "Open navigation menu" });
    await open.click();
    const drawer = page.getByRole("dialog", { name: "Admin navigation" });
    await expect(drawer).toBeVisible();

    await page.keyboard.press("Escape");
    await expect(drawer).toHaveCount(0);
    await expect(open).toBeFocused();

    await open.click();
    await drawer.getByRole("button", { name: "ខ្មែរ" }).click();
    await expect(page.locator("html")).toHaveAttribute("lang", "km");
    await page.getByRole("dialog").getByRole("link", { name: "ប្រអប់សារ" }).click();
    await expect(page).toHaveURL(/\/admin\/inbox$/, FIRST_OPEN);
    await expect(page.getByRole("dialog")).toHaveCount(0);
  });
});
