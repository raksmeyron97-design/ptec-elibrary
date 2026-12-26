import { expect, test, type Locator, type Page } from "@playwright/test";
import { touchDrag } from "./utils/touch";

// The phone shell (docs/MOBILE-GLASS-UI.md §2, Shell): Home · Explore ·
// Search · Saved · More, a sliding indicator, a one-tap search overlay, and a
// sticky top bar that steps aside on scroll-down and returns on scroll-up.
// Desktop (≥ 1024 px) must not change at all.
//
// Two things about running this against `next dev`: the dev-tools badge sits
// in the bottom-left corner — exactly over the Home tab at 360 px — so the
// Home tab is activated from the keyboard (a real path, and one the badge
// cannot intercept); and the first request for a route compiles it, so a
// navigation gets a navigation-sized timeout.

const NAVIGATION = { timeout: 20_000 };

const tabBar = (page: Page) => page.getByRole("navigation", { name: "Main navigation" });

/** The sheets and the overlay mount at browser idle; before that the Search
 *  tab is a plain link to /search and a sheet tab has to fetch its code. Tests
 *  that exercise them wait for the shell to be ready. */
async function shellReady(page: Page) {
  await page.locator("[data-search-overlay]").waitFor({ state: "attached", timeout: 20_000 });
}

async function horizontalOverflow(page: Page) {
  return page.evaluate(() => document.documentElement.scrollWidth > document.documentElement.clientWidth);
}

test.describe("phone shell at 360 px", () => {
  test.use({ viewport: { width: 360, height: 780 } });

  test("five labelled tabs, Search in the centre, every target at least 44 px", async ({ page }) => {
    await page.goto("/");
    const items = tabBar(page).getByRole("listitem");
    await expect(items).toHaveText(["Home", "Explore", "Search", "Saved", "More"]);
    const boxes = await items.evaluateAll((els) =>
      els.map((el) => {
        const r = el.getBoundingClientRect();
        return { w: r.width, h: r.height };
      }),
    );
    for (const box of boxes) {
      expect(box.w).toBeGreaterThanOrEqual(44);
      expect(box.h).toBeGreaterThanOrEqual(44);
    }
    await expect(tabBar(page).getByRole("link", { name: "Home" })).toHaveAttribute("aria-current", "page");
    // No hamburger any more: the sheets carry what the drawer did.
    await expect(page.getByRole("button", { name: "Open menu" })).toHaveCount(0);
    expect(await horizontalOverflow(page)).toBe(false);
  });

  test("the indicator slides, by transform only, to the tab that owns the route", async ({ page }) => {
    await page.goto("/books");
    const indicator = page.locator("[data-tab-indicator]");
    const explore = tabBar(page).getByRole("button", { name: "Explore" });
    await expect(indicator).toHaveAttribute("data-tab-indicator", "explore");
    await expect(explore).toHaveAttribute("aria-current", "true");
    // Geometry, not just the attribute: the pill is centred over Explore.
    await expect
      .poll(async () => {
        const [a, b] = await Promise.all([indicator.boundingBox(), explore.boundingBox()]);
        return Math.abs(a!.x + a!.width / 2 - (b!.x + b!.width / 2));
      })
      .toBeLessThanOrEqual(2);
    const transition = await indicator.evaluate((el) => getComputedStyle(el).transitionProperty);
    expect(transition.split(",").map((s) => s.trim()).sort()).toEqual(["opacity", "transform"]);

    await tabBar(page).getByRole("link", { name: "Home" }).press("Enter");
    await expect(page).toHaveURL(/\/$/, NAVIGATION);
    await expect(indicator).toHaveAttribute("data-tab-indicator", "home");
  });

  test("Search opens the overlay with the field focused — one tap, no navigation", async ({ page }) => {
    await page.goto("/books");
    await shellReady(page);
    const searchTab = tabBar(page).getByRole("link", { name: "Search" });
    await searchTab.click();

    const dialog = page.getByRole("dialog", { name: "Search the library" });
    await expect(dialog).toBeVisible();
    await expect(dialog.getByRole("searchbox")).toBeFocused();
    await expect(page).toHaveURL(/\/books$/);
    await expect(page.locator("[data-tab-indicator]")).toHaveAttribute("data-tab-indicator", "search");

    await page.keyboard.press("Escape");
    await expect(dialog).toBeHidden();
    await expect(searchTab).toBeFocused();
  });

  test("the top bar's search button opens the same overlay", async ({ page }) => {
    await page.goto("/");
    await shellReady(page);
    await page.locator("header").getByRole("link", { name: "Search the library" }).click();
    await expect(page.getByRole("dialog", { name: "Search the library" }).getByRole("searchbox")).toBeFocused();
    await expect(page).toHaveURL(/\/$/);
  });

  test("a submitted query goes to the search page", async ({ page }) => {
    await page.goto("/");
    await shellReady(page);
    await tabBar(page).getByRole("link", { name: "Search" }).click();
    const field = page.getByRole("dialog", { name: "Search the library" }).getByRole("searchbox");
    await field.fill("education");
    await field.press("Enter");
    await expect(page).toHaveURL(/\/search\?q=education$/, NAVIGATION);
  });

  test("the top bar is sticky, steps aside on scroll-down and returns on scroll-up", async ({ page }) => {
    await page.goto("/");
    const header = page.locator("header.site-header");
    await expect(header).toHaveCSS("position", "sticky");

    // Its height is the token the page-level sticky bars offset against.
    const { height, token } = await page.evaluate(() => {
      const probe = document.createElement("div");
      probe.style.height = "var(--ptec-topbar-height)";
      document.body.append(probe);
      const measured = probe.getBoundingClientRect().height;
      probe.remove();
      return {
        height: document.querySelector("header.site-header")!.getBoundingClientRect().height,
        token: measured,
      };
    });
    expect(Math.abs(height - token)).toBeLessThanOrEqual(1);

    const topbar = () => page.evaluate(() => document.documentElement.dataset.topbar);
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(topbar).toBe("hidden");
    await expect.poll(() => header.evaluate((el) => el.getBoundingClientRect().bottom)).toBeLessThanOrEqual(1);

    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(topbar).toBe("shown");
    await expect.poll(() => header.evaluate((el) => Math.round(el.getBoundingClientRect().top))).toBe(0);
  });

  test("the tab bar steps aside and returns with the top bar, and what floats on it follows", async ({ page }) => {
    await page.goto("/");
    await shellReady(page);
    const fab = page.locator("button.above-tabbar");
    const top = (l: Locator) => l.evaluate((el) => Math.round(el.getBoundingClientRect().top));
    const bottom = (l: Locator) => l.evaluate((el) => Math.round(el.getBoundingClientRect().bottom));
    const disc = tabBar(page).getByRole("link", { name: "Search" }).locator("span span").first();
    const view = page.viewportSize()!.height;
    const [barTop, fabTop] = [await top(tabBar(page)), await top(fab)];
    const length = () => page.evaluate(() => document.querySelector("footer")!.getBoundingClientRect().height);
    const footer = await length();

    await page.evaluate(() => window.scrollTo(0, 900));
    // Gone completely — the raised disc included.
    await expect.poll(() => top(disc)).toBeGreaterThanOrEqual(view);
    // The assistant's button comes down into the room, still on screen.
    await expect.poll(() => top(fab)).toBe(fabTop + 64);
    expect(await bottom(fab)).toBeLessThan(view);
    expect(await length(), "the page must not change length").toBe(footer);

    await page.evaluate(() => window.scrollTo(0, 700));
    await expect.poll(() => top(tabBar(page))).toBe(barTop);
    await expect.poll(() => top(fab)).toBe(fabTop);
  });

  test("keyboard focus brings the bars back; a tap's leftover focus does not pin them", async ({ page }) => {
    await page.goto("/");
    await shellReady(page);
    const topbar = () => page.evaluate(() => document.documentElement.dataset.topbar);
    const explore = tabBar(page).getByRole("button", { name: "Explore" });

    // Open and close a sheet by pointer: focus is handed back to the tab.
    await explore.click();
    const sheet = page.getByRole("dialog", { name: "Browse the library" });
    await sheet.getByRole("button", { name: "Close", exact: true }).click();
    await expect(sheet).toBeHidden();
    await expect(explore).toBeFocused();
    await page.evaluate(() => window.scrollTo(0, 900));
    await expect.poll(topbar).toBe("hidden");

    await page.keyboard.press("Tab");
    await expect(tabBar(page).getByRole("link", { name: "Search" })).toBeFocused();
    await expect.poll(topbar).toBe("shown");
  });

  test("Explore leads with Learning Paths; Saved and More carry what the drawer did", async ({ page }) => {
    await page.goto("/");
    await shellReady(page);

    await tabBar(page).getByRole("button", { name: "Explore" }).click();
    const explore = page.getByRole("dialog", { name: "Browse the library" });
    await expect(explore.getByRole("link").first()).toHaveAttribute("href", /\/paths$/);
    await page.keyboard.press("Escape");
    await expect(explore).toBeHidden();

    await tabBar(page).getByRole("button", { name: "Saved" }).click();
    const saved = page.getByRole("dialog", { name: "Saved & downloaded" });
    await expect(saved.getByRole("link", { name: /Downloaded books/ })).toBeVisible();
    await expect(saved.getByRole("link", { name: "Login" })).toBeVisible();
    await page.keyboard.press("Escape");
    await expect(saved).toBeHidden();

    await tabBar(page).getByRole("button", { name: "More" }).click();
    const more = page.getByRole("dialog", { name: "More" });
    await expect(more.getByRole("link", { name: /News & Events/ })).toBeVisible();
    await expect(more.getByRole("button", { name: /^About$/ })).toBeVisible();
    await expect(more.getByRole("button", { name: /Switch to (dark|light) theme/ })).toBeVisible();
    await expect(more.locator('a[href^="tel:"]')).toHaveCount(1);
    await expect(more.locator('a[href^="mailto:"]')).toHaveCount(1);
    await expect(more.getByRole("link", { name: "Login" })).toBeVisible();
  });

  test("a direct load of a Khmer URL lights the right tab, labelled in Khmer", async ({ page }) => {
    await page.goto("/km/search");
    const nav = page.getByRole("navigation", { name: "ការរុករកចម្បង" });
    await expect(nav.getByRole("listitem")).toHaveText(["ទំព័រដើម", "រុករក", "ស្វែងរក", "រក្សាទុក", "បន្ថែម"]);
    await expect(nav.getByRole("link", { name: "ស្វែងរក" })).toHaveAttribute("aria-current", "page");
    // Every label fits its slot — none is cut off.
    const clipped = await nav
      .locator("li span:last-child")
      .evaluateAll((els) => els.filter((el) => el.scrollWidth > el.clientWidth + 1).length);
    expect(clipped).toBe(0);
    expect(await horizontalOverflow(page)).toBe(false);
  });
});

// Pushed screens (MUX-01): one level below a collection the phone bar draws
// ‹ Back, and the page's title once its <h1> has gone under the bar. Back is
// a history Back when the previous entry is this site, and goes UP to the
// collection when the reader landed here — never off the site.
test.describe("pushed screens at 390 px: Back and the page title", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  // Exact: "Back to top" exists too.
  const back = (page: Page) => page.locator(".site-header").getByRole("button", { name: "Back", exact: true });

  /** The page's OWN heading, first line — read from the page rather than
   *  hard-coded, because the heading is content: #229 rewrote /about/team's
   *  from "Library Team" to "Meet the people behind PTEC Library" and every
   *  literal here broke with nothing wrong in the bar. */
  const headingFirstLine = (page: Page) =>
    page.locator("main#main-content h1").first().evaluate((h1) => {
      const lines = (h1 as HTMLElement).innerText
        .split("\n")
        .map((line) => line.replace(/\s+/g, " ").trim())
        .filter(Boolean);
      return { first: lines[0] ?? "", lineCount: lines.length };
    });

  test("Back on a pushed screen, and never on a tab root", async ({ page }) => {
    await page.goto("/about/team");
    await expect(back(page)).toBeVisible();
    const box = (await back(page).boundingBox())!;
    expect(box.width).toBeGreaterThanOrEqual(44);
    expect(box.height).toBeGreaterThanOrEqual(44);
    for (const root of ["/books", "/"]) {
      await page.goto(root);
      await expect(page.locator(".site-header .topbar-brand")).toBeVisible();
      await expect(back(page)).toHaveCount(0);
    }
  });

  test("landed from outside the site: Back goes UP to the collection", async ({ page }) => {
    // A fresh page — no in-app history, like a Telegram link or a search result.
    await page.goto("/about/team");
    await back(page).click();
    await expect(page).toHaveURL(/\/about$/, NAVIGATION);
  });

  test("arrived from inside the site: Back is a history Back, to where the reader was", async ({ page }) => {
    await page.goto("/");
    // A book opened from the homepage: UP would be /books, history is /.
    await page.locator('main a[href^="/books/"]').first().click();
    await expect(page).toHaveURL(/\/books\/[^/]+$/, NAVIGATION);
    await back(page).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, NAVIGATION);
  });

  test("without the Navigation API, a count of in-app navigations decides the same way", async ({ page }) => {
    await page.addInitScript(() => {
      Object.defineProperty(window, "navigation", { configurable: true, value: undefined });
    });
    await page.goto("/");
    await page.locator('main a[href^="/books/"]').first().click();
    await expect(page).toHaveURL(/\/books\/[^/]+$/, NAVIGATION);
    await back(page).click();
    await expect(page).toHaveURL(/localhost:\d+\/$/, NAVIGATION);

    await page.goto("/about/team"); // a fresh load resets the count: landed
    await back(page).click();
    await expect(page).toHaveURL(/\/about$/, NAVIGATION);
  });

  test("once the heading is under the bar, the bar carries the page's title — its first line", async ({ page }) => {
    const errors: string[] = [];
    page.on("pageerror", (e) => errors.push(e.message));
    page.on("console", (m) => m.type() === "error" && /hydrat/i.test(m.text()) && errors.push(m.text()));
    await page.goto("/about/team");
    const title = page.locator(".site-header .topbar-title");
    const brand = page.locator(".site-header .topbar-brand");
    await expect(back(page)).toBeVisible();
    expect(await page.evaluate(() => "topbarTitle" in document.documentElement.dataset)).toBe(false);

    // Scroll the heading away (the bar steps aside on the way down), then a
    // little back up so the bar returns with the heading still out of view.
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, -120);
    await expect(page.locator("html")).toHaveAttribute("data-topbar-title", "");
    // The heading's first line — never a bilingual heading's two lines run
    // together (that rule is pinned in TopBarBack.test.tsx; this page's
    // heading may or may not carry a second language).
    const heading = await headingFirstLine(page);
    expect(heading.first.length).toBeGreaterThan(0);
    await expect(title).toHaveText(heading.first);
    await expect(title).toHaveCSS("opacity", "1");
    await expect(title).toHaveAttribute("aria-hidden", "true");
    // The brand steps out of sight AND out of the tab order.
    await expect(brand).toHaveCSS("visibility", "hidden");

    // Back at the top the brand returns.
    await page.evaluate(() => window.scrollTo(0, 0));
    await expect(page.locator("html")).not.toHaveAttribute("data-topbar-title", "");
    await expect(brand).toHaveCSS("visibility", "visible");
    expect(errors).toEqual([]);
  });

  test("Khmer: the Back label and the title are Khmer", async ({ page }) => {
    await page.goto("/km/about/team");
    const backKm = page.locator(".site-header").getByRole("button", { name: "ថយក្រោយ", exact: true });
    await expect(backKm).toBeVisible();
    await page.mouse.wheel(0, 900);
    await page.waitForTimeout(400);
    await page.mouse.wheel(0, -120);
    const heading = await headingFirstLine(page);
    expect(heading.first, "the Khmer page's heading leads in Khmer").toMatch(/[\u1780-\u17FF]/);
    await expect(page.locator(".site-header .topbar-title")).toHaveText(heading.first);
    await backKm.click();
    await expect(page).toHaveURL(/\/km\/about$/, NAVIGATION);
  });
});

// Sheets pull down to close (MUX-02). Every sheet is a GlassSheet, so the
// More sheet stands for Explore, Saved and the search filters too. Real
// touch (CDP): the claim is made on the first touchmove, and only a real
// touch shows whether the browser scrolled instead.
test.describe("sheets pull down to close", () => {
  // Short enough that the More sheet's list overflows and can scroll.
  test.use({ viewport: { width: 390, height: 640 } });
  test.beforeEach(({ isMobile, browserName }) => {
    test.skip(!isMobile, "a pull is a touch gesture");
    test.skip(browserName !== "chromium", "CDP touch input is Chromium-only");
  });

  async function openMore(page: Page) {
    await page.goto("/");
    await shellReady(page);
    await tabBar(page).getByRole("button", { name: "More" }).click();
    const more = page.getByRole("dialog", { name: "More" });
    await expect(more).toBeVisible();
    await page.waitForTimeout(400); // the 260 ms open transition settles
    return more;
  }
  async function grip(sheet: Locator) {
    const box = (await sheet.boundingBox())!;
    return { x: box.x + box.width / 2, y: box.y + 12, height: box.height };
  }

  test("a long pull closes the sheet; a short one springs back", async ({ page }) => {
    const more = await openMore(page);
    const g = await grip(more);
    await touchDrag(page, g, { x: g.x, y: g.y + 50 }, { steps: 10, stepDelay: 40 });
    await page.waitForTimeout(400);
    await expect(more).toBeVisible();
    expect(await more.evaluate((el) => (el as HTMLElement).style.transform)).toMatch(/^translateY\(0(px)?\)$/);

    await touchDrag(page, g, { x: g.x, y: g.y + g.height * 0.5 }, { steps: 16, stepDelay: 40 });
    await expect(more).toBeHidden();
  });

  test("a fast, short flick closes it; the same pull held before the lift does not", async ({ page }) => {
    let more = await openMore(page);
    let g = await grip(more);
    expect(90, "the flick is shorter than the distance rule").toBeLessThan(g.height * 0.25);
    await touchDrag(page, g, { x: g.x, y: g.y + 90 }, { steps: 3, stepDelay: 0 });
    await expect(more).toBeHidden();

    more = await openMore(page);
    g = await grip(more);
    await touchDrag(page, g, { x: g.x, y: g.y + 90 }, { steps: 3, stepDelay: 0, holdMs: 250 });
    await page.waitForTimeout(400);
    await expect(more).toBeVisible();
  });

  test("a list scrolled down scrolls first; the sheet does not move", async ({ page }) => {
    const more = await openMore(page);
    const body = more.locator("[data-sheet-body]");
    const overflow = await body.evaluate((el) => el.scrollHeight - el.clientHeight);
    expect(overflow, "the sheet's list must overflow for this test to mean anything").toBeGreaterThan(40);
    const box = (await body.boundingBox())!;
    const mid = { x: box.x + box.width / 2, y: box.y + box.height / 2 };

    await touchDrag(page, mid, { x: mid.x, y: mid.y - 120 }, { steps: 10, stepDelay: 30 }); // scroll the list down
    await page.waitForTimeout(300);
    const scrolled = await body.evaluate((el) => el.scrollTop);
    expect(scrolled).toBeGreaterThan(0);

    await touchDrag(page, mid, { x: mid.x, y: mid.y + 150 }, { steps: 12, stepDelay: 40 }); // a pull, mid-list
    await page.waitForTimeout(400);
    await expect(more).toBeVisible();
    expect(await body.evaluate((el) => el.scrollTop)).toBeLessThan(scrolled);
    expect(await more.evaluate((el) => (el as HTMLElement).style.transform)).toMatch(/^translateY\(0(px)?\)$/);
  });

  test("the close button and Escape still close it", async ({ page }) => {
    let more = await openMore(page);
    await page.keyboard.press("Escape");
    await expect(more).toBeHidden();
    more = await openMore(page);
    await more.getByRole("button", { name: "Close", exact: true }).click();
    await expect(more).toBeHidden();
  });
});

// The current tab goes to the top (MUX-07): tapping Home on Home scrolls to
// the top instead of navigating to the page you are on, and a long press on
// a tab selects nothing and opens no link menu — native tab bars have neither.
test.describe("tab bar: tapping the current tab goes to the top", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  async function onHomeScrolled(page: Page) {
    await page.goto("/");
    await shellReady(page);
    // Next's dev-tools badge sits over the Home tab; production has none.
    await page.evaluate(() => document.querySelector("nextjs-portal")?.remove());
    await page.evaluate(() => {
      (window as unknown as { __sameDocument: boolean }).__sameDocument = true;
      window.scrollTo(0, 1700);
    });
    await expect.poll(() => page.evaluate(() => document.documentElement.dataset.topbar)).toBe("hidden");
    // The tab bar has stepped aside with the top bar: a little way back up
    // returns it, which is how a reader reaches the tab at all.
    await page.evaluate(() => window.scrollTo(0, 1600));
    await expect
      .poll(() => tabBar(page).evaluate((el) => Math.round(el.getBoundingClientRect().bottom - window.innerHeight)))
      .toBe(0);
    expect(await page.evaluate(() => window.scrollY)).toBeGreaterThan(1000);
  }
  async function tapHome(page: Page, isMobile: boolean) {
    const home = tabBar(page).getByRole("link", { name: "Home" });
    if (!isMobile) return home.click();
    const box = (await home.boundingBox())!;
    await page.touchscreen.tap(box.x + box.width / 2, box.y + box.height / 2);
  }

  test("Home on Home scrolls to the top, with no navigation", async ({ page, isMobile }) => {
    await onHomeScrolled(page);
    const requests: string[] = [];
    // A navigation to the page you are on: a document load, or an RSC request
    // for `/`. Prefetches of OTHER pages are not that — the smooth scroll to
    // the top passes links the jump to 1600 px skipped, and each is prefetched
    // the first time it is seen. Since the route-level loading boundaries went
    // (SEO Phase 1, D9) those prefetches are `?_rsc=` requests, and counting
    // them here measured the prefetcher, not this rule.
    page.on("request", (r) => {
      const { pathname } = new URL(r.url());
      if (r.resourceType() === "document" || (r.url().includes("_rsc=") && pathname === "/")) requests.push(r.url());
    });
    await tapHome(page, isMobile);
    await expect.poll(() => page.evaluate(() => window.scrollY), { timeout: 5_000 }).toBe(0);
    expect(await page.evaluate(() => (window as unknown as { __sameDocument?: boolean }).__sameDocument)).toBe(true);
    expect(requests, "no request for the page you are already on").toEqual([]);
    await expect(page).toHaveURL(/localhost:\d+\/$/);
  });

  test("under reduced motion the jump is instant", async ({ page, isMobile }) => {
    await page.emulateMedia({ reducedMotion: "reduce" });
    await onHomeScrolled(page);
    await tapHome(page, isMobile);
    await page.waitForTimeout(80); // far shorter than any smooth scroll over 1600 px
    expect(await page.evaluate(() => window.scrollY)).toBe(0);
  });

  test("a modified click on the current tab is left to the browser", async ({ page }) => {
    await page.goto("/");
    await shellReady(page);
    const prevented = await tabBar(page)
      .getByRole("link", { name: "Home" })
      .evaluate((el) => {
        const seen: boolean[] = [];
        // Bubble phase on window runs after React's root listener, so it sees
        // what the tab's handler decided; then stop the real navigation.
        const probe = (e: Event) => {
          seen.push(e.defaultPrevented);
          e.preventDefault();
        };
        window.addEventListener("click", probe);
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0 }));
        el.dispatchEvent(new MouseEvent("click", { bubbles: true, cancelable: true, button: 0, ctrlKey: true }));
        window.removeEventListener("click", probe);
        return seen;
      });
    expect(prevented).toEqual([true, false]);
  });

  test("a long press on a tab selects nothing and opens no link menu", async ({ page }) => {
    await page.goto("/");
    for (const name of ["Home", "Search"]) {
      const prevented = await tabBar(page)
        .getByRole("link", { name })
        .evaluate((el) => {
          const e = new MouseEvent("contextmenu", { bubbles: true, cancelable: true });
          el.dispatchEvent(e);
          return e.defaultPrevented;
        });
      expect(prevented, `contextmenu on ${name}`).toBe(true);
    }
    await expect(tabBar(page)).toHaveCSS("user-select", "none");
  });
});

// The bar answers the tap, not the network. The route only changes once the
// next page is ready, so on a slow connection the pill used to sit still for
// over a second — and a row picked from a sheet sent it back to the old tab
// first, then across.
test.describe("tab bar: the pill answers the tap", () => {
  test.use({ viewport: { width: 390, height: 844 } });

  /** Hold every client navigation until released; record where the pill goes. */
  async function holdNavigation(page: Page) {
    let release = () => {};
    const released = new Promise<void>((r) => (release = r));
    await page.route(/_rsc=/, async (route) => {
      await released;
      await route.continue().catch(() => {});
    });
    await page.evaluate(() => {
      const pill = document.querySelector<HTMLElement>("[data-tab-indicator]")!;
      const path: string[] = [];
      (window as unknown as { __pill: string[] }).__pill = path;
      new MutationObserver(() => path.push(pill.dataset.tabIndicator!)).observe(pill, {
        attributes: true,
        attributeFilter: ["data-tab-indicator"],
      });
    });
    return { release, pillPath: () => page.evaluate(() => (window as unknown as { __pill: string[] }).__pill) };
  }

  test("a tapped tab is selected before its page arrives, and stays right on the way Back", async ({ page }) => {
    await page.goto("/books", NAVIGATION);
    await shellReady(page);
    const { release, pillPath } = await holdNavigation(page);
    const home = tabBar(page).getByRole("link", { name: "Home" });
    await home.press("Enter");
    await expect.poll(pillPath).toEqual(["home"]);
    await expect(page).toHaveURL(/\/books$/); // the page has NOT changed yet …
    await expect(home).not.toHaveAttribute("aria-current", "page"); // … and nothing claims it has
    release();
    await expect(page).toHaveURL(/localhost:\d+\/$/, NAVIGATION);
    await expect(home).toHaveAttribute("aria-current", "page");
    // The anticipated tab must not outlive its navigation: back on the page
    // it was tapped from, the pill is that page's.
    await page.goBack(NAVIGATION);
    await expect(page.locator("[data-tab-indicator]")).toHaveAttribute("data-tab-indicator", "explore");
  });

  test("a row picked from Explore keeps the pill on Explore", async ({ page }) => {
    await page.goto("/", NAVIGATION);
    await shellReady(page);
    const { release, pillPath } = await holdNavigation(page);
    await tabBar(page).getByRole("button", { name: "Explore" }).click();
    const sheet = page.getByRole("dialog", { name: "Browse the library" });
    await sheet.locator('a[href="/theses"]').click();
    await expect(sheet).toBeHidden();
    release();
    await expect(page).toHaveURL(/\/theses$/, NAVIGATION);
    expect(await pillPath()).toEqual(["explore"]);
  });

  test("a sticky page bar rides with the top bar: no hole opens between them", async ({ page }) => {
    await page.goto("/about/team", NAVIGATION);
    await shellReady(page);
    const gap = await page.evaluate(async () => {
      const frame = () => new Promise(requestAnimationFrame);
      const header = document.querySelector<HTMLElement>(".site-header")!;
      const under = [...document.querySelectorAll<HTMLElement>(".under-topbar")].find((el) => el.offsetHeight > 0)!;
      window.scrollTo({ top: 1400, behavior: "instant" });
      while (header.getBoundingClientRect().bottom > 0.5) await frame();
      window.scrollTo({ top: 1340, behavior: "instant" });
      let worst = 0;
      const start = performance.now();
      while (performance.now() - start < 500) {
        await frame();
        worst = Math.max(worst, under.getBoundingClientRect().top - header.getBoundingClientRect().bottom);
      }
      return { worst, rests: under.getBoundingClientRect().top - header.getBoundingClientRect().bottom };
    });
    expect(gap.worst).toBeLessThanOrEqual(2);
    expect(Math.abs(gap.rests)).toBeLessThanOrEqual(1);
  });
});

test.describe("desktop at 1280 px is untouched", () => {
  test.use({ viewport: { width: 1280, height: 900 } });

  test("a pushed screen draws no Back and no title swap", async ({ page }) => {
    await page.goto("/about/team");
    await expect(page.locator(".site-header").getByRole("button", { name: "Back", exact: true })).toBeHidden();
    await expect(page.locator(".site-header .topbar-title")).toBeHidden();
    await expect(page.locator(".site-header .topbar-brand")).toBeVisible();
  });

  test("no tab bar, no sticky phone header, the full navigation", async ({ page }) => {
    await page.goto("/");
    await expect(tabBar(page)).toBeHidden();
    await expect(page.locator("header.site-header")).toHaveCSS("position", "relative");
    await expect(page.locator("header").getByRole("button", { name: /Digital Library/ })).toBeVisible();
    // The search button stays a plain link here: it navigates, no overlay.
    await shellReady(page);
    await page.locator("header").getByRole("link", { name: "Search the library" }).first().click();
    await expect(page).toHaveURL(/\/search$/, NAVIGATION);
    await expect(page.getByRole("dialog", { name: "Search the library" })).toHaveCount(0);
  });
});
