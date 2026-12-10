import { expect, test, type Page } from "@playwright/test";

// One content edge for the whole public site (app/globals.css →
// page-container / page-container-narrow): the header, the footer and every
// page start their content on the same vertical line and end it on the same
// one — 1440px of content centred on a wide screen (1080px for the narrow
// reading/list pages), the screen minus a fluid gutter below that.

const WIDTHS = [375, 768, 1024, 1280, 1440, 1728, 1920, 2560] as const;
const PAGE_MAX = 1440;
const PAGE_MAX_NARROW = 1080;

/** The gutter clamp(16px, 4vw, 32px), as the browser resolves it. */
const gutter = (width: number) => Math.min(32, Math.max(16, width * 0.04));

/** Where content starts for a container of `max` at viewport `width`. */
const expectedLeft = (width: number, max = PAGE_MAX) =>
  (width - Math.min(max, width - 2 * gutter(width))) / 2;

/** The content box (inside the gutter) of every visible container matching `selector`. */
async function contentEdges(page: Page, selector: string) {
  return page.evaluate((sel) => {
    return Array.from(document.querySelectorAll<HTMLElement>(sel))
      .filter((el) => el.getClientRects().length > 0)
      .map((el) => {
        const box = el.getBoundingClientRect();
        const style = getComputedStyle(el);
        return {
          left: box.left + parseFloat(style.paddingLeft),
          right: box.right - parseFloat(style.paddingRight),
        };
      });
  }, selector);
}

const left = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().left);

async function expectNoHorizontalScroll(page: Page) {
  const overflow = await page.evaluate(
    () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
  );
  expect(overflow).toBeLessThanOrEqual(0);
}

function expectEdges(edges: { left: number; right: number }[], width: number, max = PAGE_MAX) {
  const l = expectedLeft(width, max);
  expect(edges.length).toBeGreaterThan(0);
  for (const edge of edges) {
    expect(Math.abs(edge.left - l)).toBeLessThanOrEqual(1);
    expect(Math.abs(edge.right - (width - l))).toBeLessThanOrEqual(1);
  }
}

// Pages that render from the seed alone. `narrow` pages use
// page-container-narrow; every other page the wide container.
const PAGES: { path: string; narrow?: boolean }[] = [
  { path: "/" },
  { path: "/books" },
  { path: "/catalogs" },
  { path: "/theses" },
  { path: "/journals" },
  { path: "/paths" },
  { path: "/posts" },
  { path: "/about" },
  { path: "/contact" },
  { path: "/policy" },
  { path: "/authors", narrow: true },
  { path: "/subjects", narrow: true },
];

test.describe("The header and footer share the page edge", () => {
  for (const width of WIDTHS) {
    test(`header and footer at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/");

      expectEdges(await contentEdges(page, "header.site-header .page-container"), width);
      expectEdges(await contentEdges(page, "footer .page-container"), width);
      // The brand starts on that line (no Back button on the homepage).
      expect(Math.abs((await left(page, ".topbar-brand")) - expectedLeft(width))).toBeLessThanOrEqual(1);
      await expectNoHorizontalScroll(page);
    });
  }
});

test.describe("Every public page starts on the header's edge", () => {
  for (const { path, narrow } of PAGES) {
    for (const width of [375, 1280, 1728] as const) {
      test(`${path} at ${width}px`, async ({ page }) => {
        await page.setViewportSize({ width, height: 900 });
        await page.goto(path);

        const selector = narrow
          ? "#main-content .page-container-narrow"
          : "#main-content .page-container";
        expectEdges(await contentEdges(page, selector), width, narrow ? PAGE_MAX_NARROW : PAGE_MAX);
        await expectNoHorizontalScroll(page);
      });
    }
  }
});

test.describe("About pages share one content edge", () => {
  for (const width of WIDTHS) {
    test(`/about at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/about");

      const edges = await contentEdges(page, "main .page-container");
      expect(edges.length).toBeGreaterThan(3);
      expectEdges(edges, width);

      // The page title starts on that line.
      expect(Math.abs((await left(page, "main h1")) - expectedLeft(width))).toBeLessThanOrEqual(1);
      await expectNoHorizontalScroll(page);
    });

    test(`/about/committee at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/about/committee");

      const [edge] = await contentEdges(page, "main .page-container");
      const l = expectedLeft(width);
      expect(Math.abs(edge.left - l)).toBeLessThanOrEqual(1);

      if (width < 1024) {
        // One column: the title is on the page edge.
        expect(Math.abs((await left(page, "main h1")) - l)).toBeLessThanOrEqual(1);
      } else {
        // From lg the rail starts on the page edge, with the breadcrumb.
        const rail = await left(page, "main aside");
        const crumbs = await left(page, "main nav[aria-label='Breadcrumb'] ol");
        expect(Math.abs(rail - l)).toBeLessThanOrEqual(1);
        expect(Math.abs(crumbs - l)).toBeLessThanOrEqual(1);
      }
      await expectNoHorizontalScroll(page);
    });
  }
});
