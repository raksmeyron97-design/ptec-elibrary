import { expect, test, type Page } from "@playwright/test";

// One content edge for the About section (app/globals.css → page-container):
// every band of /about, and every About sub-page, starts its content on the
// same vertical line and ends it on the same one — 1280px of content centred
// on a wide screen, the screen minus a fluid gutter below that.

const WIDTHS = [375, 768, 1024, 1280, 1440, 1920] as const;
const PAGE_MAX = 1280;

/** The gutter clamp(20px, 4vw, 40px), as the browser resolves it. */
const gutter = (width: number) => Math.min(40, Math.max(20, width * 0.04));

async function contentEdges(page: Page) {
  return page.evaluate(() =>
    Array.from(document.querySelectorAll<HTMLElement>("main .page-container")).map((el) => {
      const box = el.getBoundingClientRect();
      const style = getComputedStyle(el);
      return {
        left: box.left + parseFloat(style.paddingLeft),
        right: box.right - parseFloat(style.paddingRight),
      };
    }),
  );
}

const left = (page: Page, selector: string) =>
  page.locator(selector).first().evaluate((el) => el.getBoundingClientRect().left);

test.describe("About pages share one content edge", () => {
  for (const width of WIDTHS) {
    test(`/about at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/about");

      const edges = await contentEdges(page);
      expect(edges.length).toBeGreaterThan(3);

      // The expected edges: centred 1280px, or the screen minus the gutter.
      const content = Math.min(PAGE_MAX, width - 2 * gutter(width));
      const expectedLeft = (width - content) / 2;
      for (const edge of edges) {
        expect(Math.abs(edge.left - expectedLeft)).toBeLessThanOrEqual(1);
        expect(Math.abs(edge.right - (width - expectedLeft))).toBeLessThanOrEqual(1);
      }

      // The page title starts on that line.
      expect(Math.abs((await left(page, "main h1")) - expectedLeft)).toBeLessThanOrEqual(1);
      // And nothing runs past the screen.
      const overflow = await page.evaluate(
        () => document.documentElement.scrollWidth - document.documentElement.clientWidth,
      );
      expect(overflow).toBeLessThanOrEqual(0);
    });

    test(`/about/committee at ${width}px`, async ({ page }) => {
      await page.setViewportSize({ width, height: 900 });
      await page.goto("/about/committee");

      const [edge] = await contentEdges(page);
      const content = Math.min(PAGE_MAX, width - 2 * gutter(width));
      const expectedLeft = (width - content) / 2;
      expect(Math.abs(edge.left - expectedLeft)).toBeLessThanOrEqual(1);

      if (width < 1024) {
        // One column: the title is on the page edge.
        expect(Math.abs((await left(page, "main h1")) - expectedLeft)).toBeLessThanOrEqual(1);
      } else {
        // From lg the rail and the content are centred as one block, and the
        // breadcrumb lines up with the rail rather than with the page edge.
        const rail = await left(page, "main aside");
        const crumbs = await left(page, "main nav[aria-label='Breadcrumb'] ol");
        expect(Math.abs(rail - crumbs)).toBeLessThanOrEqual(1);
        expect(rail).toBeGreaterThanOrEqual(expectedLeft - 1);
      }
    });
  }
});
