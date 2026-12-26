import { expect, test, type Page } from "@playwright/test";

// The skeleton shown between a tap and a slow page
// (components/layout/NavigationSkeleton.tsx), and the progress line that runs
// for the same wait. Client navigations are held on the wire, so "slow" is
// exactly as long as each test says.

const NAVIGATION = { timeout: 60_000 };
test.use({ viewport: { width: 390, height: 844 } });
test.describe.configure({ timeout: 90_000 });

const skeleton = (page: Page) => page.locator("[data-navigation-skeleton]");
const line = (page: Page) => page.locator(".nav-progress");

async function ready(page: Page, url: string) {
  await page.goto(url, NAVIGATION);
  await page.locator("[data-search-overlay]").waitFor({ state: "attached", ...NAVIGATION });
  await page.evaluate(() => document.querySelector("nextjs-portal")?.remove());
}
async function hold(page: Page) {
  let release = () => {};
  const released = new Promise<void>((r) => (release = r));
  await page.route(/_rsc=/, async (route) => {
    await released;
    await route.continue().catch(() => {});
  });
  return release;
}
async function pickFromExplore(page: Page, href: string) {
  await page.getByRole("navigation", { name: "Main navigation" }).getByRole("button", { name: "Explore" }).click();
  await page.getByRole("dialog").locator(`a[href="${href}"]`).click();
}

test("a slow page shows its skeleton and a running line; both leave when it arrives", async ({ page }) => {
  await ready(page, "/");
  const release = await hold(page);
  await pickFromExplore(page, "/theses");
  await expect(skeleton(page)).toHaveAttribute("data-navigation-skeleton", "papers");
  await expect(line(page)).toHaveAttribute("data-phase", "run");
  await expect(page).toHaveURL(/localhost:\d+\/$/);

  await expect(page.getByRole("dialog")).toHaveCount(0); // the sheet has finished leaving

  // It covers the page and nothing else: both bars stay usable above it.
  const hit = await page.evaluate(() => {
    const at = (x: number, y: number) => document.elementFromPoint(x, y);
    return {
      page: !!at(195, 420)?.closest("[data-navigation-skeleton]"),
      header: !!at(80, 30)?.closest(".site-header"),
      tabs: !!at(40, 815)?.closest(".tab-bar"),
    };
  });
  expect(hit).toEqual({ page: true, header: true, tabs: true });

  release();
  await expect(page).toHaveURL(/\/theses$/, NAVIGATION);
  await expect(skeleton(page)).toHaveCount(0);
  await expect(line(page)).toHaveAttribute("data-phase", "done");
  await expect(page.locator("main h1").first()).toBeVisible();
});

test("from far down a page, the skeleton starts under the returning top bar", async ({ page }) => {
  await ready(page, "/books");
  await page.evaluate(() => window.scrollTo(0, 1200));
  await expect.poll(() => page.evaluate(() => document.documentElement.dataset.topbar)).toBe("hidden");
  await hold(page);
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>('footer a[href="/about"]')!.click());
  await expect(skeleton(page)).toBeVisible();
  await expect
    .poll(() =>
      page.evaluate(() => {
        const bottom = document.querySelector(".site-header")!.getBoundingClientRect().bottom;
        return Math.abs(document.querySelector("[data-navigation-skeleton]")!.getBoundingClientRect().top - bottom);
      }),
    )
    .toBeLessThanOrEqual(1);
});

test("changing your mind: the last tap wins, and the page you are on needs no skeleton", async ({ page }) => {
  await ready(page, "/theses");
  const release = await hold(page);
  await pickFromExplore(page, "/books");
  await expect(skeleton(page)).toHaveAttribute("data-navigation-skeleton", "shelf");
  await pickFromExplore(page, "/authors");
  await expect(skeleton(page)).toHaveAttribute("data-navigation-skeleton", "list");
  release();
  await expect(page).toHaveURL(/\/authors$/, NAVIGATION);
  await expect(skeleton(page)).toHaveCount(0);
});

test("the old page is never painted back between the skeleton and the new page", async ({ page }) => {
  await ready(page, "/");
  test.skip(!(await page.evaluate(() => "startViewTransition" in document)), "no View Transitions API here");
  await page.evaluate(() => {
    const seen: string[] = [];
    (window as unknown as { __vt: string[] }).__vt = seen;
    const start = document.startViewTransition.bind(document);
    document.startViewTransition = ((arg: Parameters<typeof start>[0]) => {
      const transition = start(arg);
      void transition.ready
        .then(() => {
          for (const a of document.getAnimations()) {
            const pseudo = String((a.effect as KeyframeEffect | null)?.pseudoElement ?? "");
            if (pseudo.includes("view-transition")) seen.push((a as CSSAnimation).animationName);
          }
        })
        .catch(() => {});
      return transition;
    }) as typeof document.startViewTransition;
  });
  const release = await hold(page);
  await page.evaluate(() => document.querySelector<HTMLAnchorElement>('footer a[href="/about"]')!.click());
  await expect(skeleton(page)).toBeVisible();
  release();
  await expect(page).toHaveURL(/\/about$/, NAVIGATION);
  await page.waitForTimeout(500);
  expect(await page.evaluate(() => (window as unknown as { __vt: string[] }).__vt)).not.toContain("page-enter");
  await expect(page.locator("html")).not.toHaveAttribute("data-nav-skeleton", "");
});

test("the HTML the server sends has no skeleton in it", async ({ request }) => {
  for (const url of ["/books", "/theses", "/about"]) {
    const html = await (await request.get(url)).text();
    // The attribute as MARKUP — the flight payload may name the component.
    expect(html).not.toMatch(/<div[^>]*data-navigation-skeleton/);
    expect(html).toMatch(/<h1/);
  }
});
