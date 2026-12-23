import { expect, test, type Page } from "@playwright/test";

/**
 * Motion on the journal pages (docs/journals-redesign/MOTION-PROMPT.md):
 * nothing plays for a reader who asked for less, nothing is missing without
 * JavaScript, and quick use always ends in the right state.
 * Runs against the seeded stack (supabase/seed.sql §11).
 */
const ARTICLE = "/journals/articles/first-posting-graduates-longitudinal";

/** What is moving inside the page's own content. The site's header and footer are not ours to judge. */
const running = (page: Page) =>
  page.evaluate(() =>
    document
      .getAnimations()
      .filter((a) => a.playState === "running")
      .map((a) => ({ a, el: (a.effect as KeyframeEffect | null)?.target }))
      .filter(({ a, el }) => el?.closest(".journal-page, [data-article-media]") && Number(a.effect?.getComputedTiming().duration ?? 0) > 1)
      .map(({ a, el }) => `${(a as CSSAnimation).animationName ?? (a as CSSTransition).transitionProperty ?? "script"} on ${el?.tagName}.${el?.className}`)
      // A colour or focus ring easing in is a state, not movement.
      .filter((name) => !/color|fill|gradient|shadow/i.test(name.split(" on ")[0])),
  );

async function open(page: Page, path: string) {
  await page.goto(path);
  await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
  await page.waitForLoadState("networkidle");
}

test.describe("reduced motion", () => {
  test.use({ contextOptions: { reducedMotion: "reduce" } });

  test("the reference box, the full-size view and the sort menu open without moving", async ({ page }) => {
    await open(page, ARTICLE);
    expect(await running(page)).toEqual([]);

    await page.locator("#abstract a[data-reference]").first().click();
    const box = page.getByRole("dialog", { name: /^Reference/ });
    await expect(box).toBeFocused();
    expect(await running(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);

    await page.locator("#figures").getByRole("button", { name: /View full size/ }).first().click();
    const view = page.locator("dialog[data-article-media]");
    await expect(view).toBeVisible();
    expect(await running(page)).toEqual([]);
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();

    await open(page, "/journals");
    const sort = page.locator('main button[aria-haspopup="listbox"], .journal-page button[aria-haspopup="listbox"]').first();
    await sort.click();
    await expect(page.getByRole("listbox")).toBeVisible();
    expect(await running(page)).toEqual([]);
  });
});

test.describe("without JavaScript", () => {
  test.use({ javaScriptEnabled: false });

  test("the list and the article are complete", async ({ page }) => {
    for (const path of ["/journals", ARTICLE]) {
      await page.goto(path);
      await expect(page.getByRole("heading", { level: 1 })).toBeVisible();
      // After the header's one arrival, nothing on the page is left see-through.
      await page.waitForTimeout(1600);
      const faint = await page.locator(".journal-page :is(h1, h2, h3, p, li, figure, table)").evaluateAll((els) =>
        els
          .filter((el) => el.getClientRects().length > 0)
          .filter((el) => {
            for (let n: Element | null = el; n; n = n.parentElement) if (Number(getComputedStyle(n).opacity) < 1) return true;
            return false;
          })
          .map((el) => el.outerHTML.slice(0, 120)),
      );
      expect(faint, path).toEqual([]);
    }
    await expect(page.locator("#abstract")).toContainText(/\w/);
  });
});

test.describe("quick use", () => {
  test.use({ contextOptions: { reducedMotion: "no-preference" } });

  test("three tabs in a row end on the last one, with one marker under it", async ({ page }) => {
    await open(page, ARTICLE);
    const tabs = page.locator("#cite").getByRole("tab");
    for (const i of [1, 2, 3]) await tabs.nth(i).click({ noWaitAfter: true });
    await expect(tabs.nth(3)).toHaveAttribute("aria-selected", "true");
    await expect(page.locator("#cite [data-marker]")).toHaveCount(1);
    await expect.poll(() => running(page)).toEqual([]);
    const [tab, marker] = await Promise.all([tabs.nth(3).boundingBox(), page.locator("#cite [data-marker]").boundingBox()]);
    expect(Math.abs(tab!.x - marker!.x)).toBeLessThan(1);
    expect(Math.abs(tab!.width - marker!.width)).toBeLessThan(1);
  });

  test("the full-size view can be closed while it opens and opened while it closes", async ({ page }) => {
    await open(page, ARTICLE);
    const button = page.locator("#figures").getByRole("button", { name: /View full size/ }).first();
    const view = page.locator("dialog[data-article-media]");
    await button.click();
    await page.keyboard.press("Escape");
    // The page is live again at once, while the picture is still on its way back.
    await expect(button).toBeFocused({ timeout: 1000 });
    await page.keyboard.press("Enter");
    await expect.poll(() => running(page)).toEqual([]);
    await expect(view).toHaveAttribute("open", "");
    await expect(view).toHaveCSS("opacity", "1");
    await expect(view.locator("img")).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(view).toBeHidden();
    await expect(button).toBeFocused();
  });

  test("a mouse at rest on a reference opens it; Escape closes it", async ({ page, isMobile }) => {
    test.skip(isMobile, "no mouse on a phone");
    await open(page, ARTICLE);
    const number = page.locator("#abstract a[data-reference]").first();
    await number.hover();
    const box = page.getByRole("dialog", { name: /^Reference/ });
    await expect(box).toBeVisible();
    await expect(box).not.toBeFocused();
    await box.hover();
    await page.waitForTimeout(400);
    await expect(box).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(box).toHaveCount(0);
  });
});
