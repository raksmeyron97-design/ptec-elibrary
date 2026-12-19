import { expect, test, type Locator, type Page } from "@playwright/test";

// The header's two mega-menus (components/layout/nav-menu.tsx). Their open
// state is a data-state attribute on the panel, which is also what the CSS
// animates from — so these tests read the same attribute the motion does.

const MENUS = [
  { label: "Digital Library", name: /Digital Library/ },
  { label: "About", name: /^About$/ },
] as const;

function trigger(page: Page, name: RegExp) {
  return page.locator("header").getByRole("button", { name });
}

async function panelOf(page: Page, button: Locator) {
  const id = await button.getAttribute("aria-controls");
  expect(id).toBeTruthy();
  return page.locator(`[id="${id}"]`);
}

test.describe("Header menus open and close", () => {
  test.beforeEach(async ({ page }) => {
    await page.setViewportSize({ width: 1440, height: 900 });
    await page.goto("/about/rules");
  });

  for (const menu of MENUS) {
    test(`${menu.label}: open after hovering, closed after Escape`, async ({ page }) => {
      const button = trigger(page, menu.name);
      const panel = await panelOf(page, button);
      await expect(panel).toHaveAttribute("data-state", "closed");

      await button.hover();
      await expect(panel).toHaveAttribute("data-state", "open");
      await expect(button).toHaveAttribute("aria-expanded", "true");

      await page.keyboard.press("Escape");
      await expect(panel).toHaveAttribute("data-state", "closed");
      await expect(button).toHaveAttribute("aria-expanded", "false");
      await expect(button).toBeFocused();
    });

    test(`${menu.label}: open after clicking, closed after Escape`, async ({ page }) => {
      const button = trigger(page, menu.name);
      const panel = await panelOf(page, button);

      await button.click();
      await expect(panel).toHaveAttribute("data-state", "open");

      await page.keyboard.press("Escape");
      await expect(panel).toHaveAttribute("data-state", "closed");
      await expect(button).toBeFocused();
    });
  }

  test("hovering the other trigger moves straight to its menu", async ({ page }) => {
    const library = trigger(page, /Digital Library/);
    const about = trigger(page, /^About$/);
    const libraryPanel = await panelOf(page, library);
    const aboutPanel = await panelOf(page, about);

    await library.hover();
    await expect(libraryPanel).toHaveAttribute("data-state", "open");
    await about.hover();
    await expect(aboutPanel).toHaveAttribute("data-state", "open");
    await expect(libraryPanel).toHaveAttribute("data-state", "closed");

    // Leaving both the trigger and the panel closes it.
    await page.mouse.move(700, 880);
    await expect(aboutPanel).toHaveAttribute("data-state", "closed");
  });

  test("external collections open in a new tab and say so", async ({ page }) => {
    const library = trigger(page, /Digital Library/);
    await library.click();
    const menu = page.getByRole("navigation", { name: "Digital Library" });
    const sva = menu.getByRole("link", { name: /^SVA Library \(Opens in a new tab\)$/ });
    await expect(sva).toHaveAttribute("target", "_blank");
    await expect(sva).toHaveAttribute("rel", /noopener/);
  });

  test("reduced motion keeps only the fade", async ({ page }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    const library = trigger(page, /Digital Library/);
    const panel = await panelOf(page, library);
    // Closed, it is not lifted or shrunk: there is no transform to animate.
    expect(await panel.evaluate((el) => getComputedStyle(el).transform)).toBe("none");

    await library.click();
    await expect(panel).toHaveAttribute("data-state", "open");
    const style = await panel.evaluate((el) => {
      const s = getComputedStyle(el);
      const item = el.querySelector(".nm-stagger");
      return {
        property: s.transitionProperty,
        itemTransform: item ? getComputedStyle(item).transform : "missing",
        itemDelay: item ? getComputedStyle(item).transitionDelay : "missing",
      };
    });
    expect(style.property).not.toContain("transform");
    expect(style.itemTransform).toBe("none");
    // No stagger: every row arrives at once.
    expect(style.itemDelay.split(",").every((d) => parseFloat(d) === 0)).toBe(true);
  });
});

test("the panel stays inside the page container on a narrow desktop", async ({ page }) => {
  await page.setViewportSize({ width: 1024, height: 800 });
  await page.goto("/about/rules");
  const library = trigger(page, /Digital Library/);
  const panel = await panelOf(page, library);
  await library.click();
  await expect(panel).toHaveAttribute("data-state", "open");
  const box = await panel.boundingBox();
  const viewport = await page.evaluate(() => document.documentElement.clientWidth);
  // --page-gutter is 32px at this width.
  expect(box!.x).toBeGreaterThanOrEqual(32 - 0.5);
  expect(box!.x + box!.width).toBeLessThanOrEqual(viewport - 32 + 0.5);
});
