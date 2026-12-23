import { expect, test, type Page } from "@playwright/test";
import { PTEC_PUBLICATIONS_URL } from "../lib/journals/urls";
import { mergedSitemap } from "./utils/sitemap";
import { jsonLdNodes } from "./utils/jsonld";

/**
 * Publications → Journals (migration 0148, docs/JOURNALS-ARCHITECTURE.md).
 *
 * Runs against the seeded stack (supabase/seed.sql §11): three published
 * journals, one unpublished one, CJTE Vol. 7 No. 2 with an article and
 * CJTE Vol. 7 No. 3 published but EMPTY, and a draft article.
 */
const CJTE = "cambodian-journal-of-teacher-education";
const ARTICLE = "first-posting-graduates-longitudinal";

test.describe("legacy /publications URLs: one 301 hop, locale kept", () => {
  for (const [from, to] of [
    ["/publications", "/journals"],
    ["/en/publications", "/journals"],
    ["/km/publications", "/km/journals"],
    [`/publications/${ARTICLE}`, `/journals/articles/${ARTICLE}`],
    [`/en/publications/${ARTICLE}`, `/journals/articles/${ARTICLE}`],
    [`/km/publications/${ARTICLE}`, `/km/journals/articles/${ARTICLE}`],
    ["/publications?journal=Journal%20of%20Chemical%20Education", "/journals?journal=Journal%20of%20Chemical%20Education"],
  ] as const) {
    test(`${from} → ${to}`, async ({ request }) => {
      const res = await request.get(from, { maxRedirects: 0 });
      expect(res.status()).toBe(301);
      const location = new URL(res.headers()["location"], "http://x");
      expect(`${location.pathname}${location.search}`).toBe(to);
      // …and the destination answers 200 itself: no chain, no dead end.
      const final = await request.get(to, { maxRedirects: 0 });
      expect(final.status()).toBe(200);
    });
  }
});

test.describe("journal routes answer real statuses", () => {
  for (const [path, status] of [
    ["/journals", 200],
    ["/km/journals", 200],
    [`/journals/${CJTE}`, 200],
    [`/journals/${CJTE}/issues`, 200],
    [`/journals/${CJTE}/issues/vol-7-issue-2`, 200],
    [`/km/journals/${CJTE}/issues/vol-7-issue-2`, 200],
    [`/journals/articles/${ARTICLE}`, 200],
    // A published issue with no article is not a page (no orphan issue).
    [`/journals/${CJTE}/issues/vol-7-issue-3`, 404],
    ["/journals/ptec-working-papers", 404], // unpublished journal
    ["/journals/articles/multigrade-teaching-working-paper", 404], // draft article
    ["/journals/no-such-journal", 404],
    ["/journals/no-such-journal/issues", 404],
    ["/journals/articles/no-such-article", 404],
  ] as const) {
    test(`${path} → ${status}`, async ({ request }) => {
      const res = await request.get(path, { maxRedirects: 0 });
      expect(res.status()).toBe(status);
    });
  }
});

test.describe("the article sits inside the journal graph", () => {
  test("canonical, Scholar tags and the Issue → Volume → Periodical chain", async ({ page }) => {
    await page.goto(`/journals/articles/${ARTICLE}`);
    await expect(page.locator('link[rel="canonical"]')).toHaveAttribute("href", new RegExp(`/journals/articles/${ARTICLE}$`));
    await expect(page.locator('meta[name="citation_journal_title"]')).toHaveAttribute("content", "Cambodian Journal of Teacher Education");
    await expect(page.locator('meta[name="citation_volume"]')).toHaveAttribute("content", "7");
    await expect(page.locator('meta[name="citation_issue"]')).toHaveAttribute("content", "2");
    const article = (await jsonLdNodes(page)).find((b) => b["@type"] === "ScholarlyArticle");
    expect(article.isPartOf["@type"]).toBe("PublicationIssue");
    expect(article.isPartOf.isPartOf["@type"]).toBe("PublicationVolume");
    expect(article.isPartOf.isPartOf.isPartOf["@type"]).toBe("Periodical");
    // The breadcrumb names the journal and the issue as real pages.
    const crumbs = page.getByRole("navigation", { name: "Breadcrumb" });
    // In the markup at every width; on screen from `lg`. A phone shows one step
    // back to the issue instead (redesign step 2).
    await expect(crumbs.locator("a", { hasText: /^Journals$/ })).toHaveAttribute("href", "/journals");
    await expect(crumbs.locator("a", { hasText: /^Cambodian Journal of Teacher Education$/ })).toHaveAttribute(
      "href",
      "/journals/cambodian-journal-of-teacher-education",
    );
    const issue = crumbs.getByRole("link", { name: /Vol\. 7, No\. 2/ });
    await expect(issue).toBeVisible();
    await expect(issue).toHaveAttribute("href", "/journals/cambodian-journal-of-teacher-education/issues/vol-7-issue-2");
  });

  test("the journal page is a Periodical and links its issues", async ({ page }) => {
    await page.goto(`/journals/${CJTE}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Cambodian Journal of Teacher Education");
    expect((await jsonLdNodes(page)).some((b) => b["@type"] === "Periodical")).toBe(true);
    await expect(page.locator(`a[href="/journals/${CJTE}/issues/vol-7-issue-2"]`).first()).toBeVisible();
    // The invalid fixture ISSN (2789-0001) is never displayed.
    await expect(page.getByText("2789-0001")).toHaveCount(0);
  });
});

test.describe("navigation: Journals inside, Publications ↗ outside", () => {
  test("desktop menu and footer", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/");
    await page.getByRole("button", { name: /Digital Library/i }).click();
    const menu = page.getByRole("navigation", { name: "Digital Library" });
    await expect(menu.getByRole("link", { name: /^Journals/ })).toHaveAttribute("href", "/journals");
    const external = menu.locator(`a[href="${PTEC_PUBLICATIONS_URL}"]`);
    await expect(external).toHaveAttribute("target", "_blank");
    await expect(external).toHaveAttribute("rel", /noopener/);
    // Nothing on the page links the retired internal collection.
    expect(await page.locator('a[href^="/publications"], a[href^="/km/publications"]').count()).toBe(0);

    const footer = page.locator("footer");
    await expect(footer.locator('a[href="/journals"]')).toBeVisible();
    await expect(footer.locator(`a[href="${PTEC_PUBLICATIONS_URL}"]`)).toHaveAttribute("target", "_blank");
  });
});

test.describe("sitemap", () => {
  test("advertises journal, issue and article URLs and no /publications URL", async ({ request }) => {
    const xml = await mergedSitemap(request);
    expect(xml).toContain(`/journals/${CJTE}</loc>`);
    expect(xml).toContain(`/journals/${CJTE}/issues/vol-7-issue-2</loc>`);
    expect(xml).toContain(`/journals/articles/${ARTICLE}</loc>`);
    expect(xml).not.toContain(`/journals/${CJTE}/issues/vol-7-issue-3<`);
    expect(xml).not.toContain("ptec-working-papers");
    expect(xml).not.toMatch(/\/publications[/<]/);
  });
});

/**
 * Journals redesign (0166, decision 2026-10-02: the library INDEXES journals).
 * Seed: CJTE has an OFFICIAL Khmer title, open access and a PTEC-staff author
 * (Sok Dara); JCE's Khmer title is a LIBRARY TRANSLATION.
 */
const JCE = "journal-of-chemical-education";

test.describe("journal page: identity, contents and trust", () => {
  test("a library translation is labelled and is never the journal's name", async ({ page }) => {
    await page.goto(`/km/journals/${JCE}`);
    // The H1 on the Khmer page stays the publisher's own title.
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Journal of Chemical Education");
    await expect(page.getByText("ការបកប្រែរបស់បណ្ណាល័យ").first()).toBeVisible();
    const periodical = (await jsonLdNodes(page)).find((b) => b["@type"] === "Periodical");
    expect(periodical.alternateName).toBeUndefined();
    expect(periodical.isAccessibleForFree).toBeUndefined(); // hybrid claims nothing
  });

  test("an official Khmer title IS the name on /km, and an open journal claims free access", async ({ page }) => {
    await page.goto(`/km/journals/${CJTE}`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("ទស្សនាវដ្ដីគរុកោសល្យកម្ពុជា");
    const periodical = (await jsonLdNodes(page)).find((b) => b["@type"] === "Periodical");
    expect(periodical.alternateName).toBe("ទស្សនាវដ្ដីគរុកោសល្យកម្ពុជា");
    expect(periodical.isAccessibleForFree).toBe(true);
  });

  test("the current issue's table of contents leads, and nothing is listed twice", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/journals/${CJTE}`);
    const current = page.locator("#journal-current");
    await expect(current.getByRole("heading", { level: 2 })).toHaveText("Current issue");
    const tocLinks = await current.locator('a[href^="/journals/articles/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    const moreLinks = await page.locator('#journal-more a[href^="/journals/articles/"]').evaluateAll((as) => as.map((a) => a.getAttribute("href")));
    expect(tocLinks.length).toBeGreaterThan(0);
    expect(moreLinks.filter((h) => tocLinks.includes(h))).toEqual([]);
    // DOIs are full https://doi.org links (Crossref display guidelines).
    const doi = current.locator('a[href^="https://doi.org/"]').first();
    await expect(doi).toHaveText(/^https:\/\/doi\.org\//);
  });

  test("the left column starts level with the title, and Details states quality and access once", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/journals/${CJTE}`);
    const masthead = await page.locator("#journal-masthead").boundingBox();
    const rail = await page.getByRole("complementary").filter({ has: page.locator('a[href="#journal-details"]') }).boundingBox();
    expect(Math.abs((rail?.y ?? 0) - (masthead?.y ?? 0))).toBeLessThan(2);
    const details = page.locator("#journal-details");
    await expect(details).toContainText("Open access");
    await expect(details).toContainText("Double-blind peer review");
    await expect(details).toContainText("CC BY 4.0");
    const labels = await details.locator("dt").allTextContents();
    expect(new Set(labels).size).toBe(labels.length);
  });

  test("PTEC authors in this journal comes from the staff flag", async ({ page }) => {
    await page.goto(`/journals/${CJTE}`);
    const block = page.locator("#journal-ptec-authors");
    await expect(block).toContainText("Sok Dara");
    // Chan Sophea co-authors here but is not flagged as PTEC staff.
    await expect(block).not.toContainText("Chan Sophea");
  });

  test("labelled ISSNs: print and online are different numbers", async ({ page }) => {
    await page.goto(`/journals/${JCE}`);
    const masthead = page.locator("#journal-masthead");
    await expect(masthead).toContainText("Print ISSN 0021-9584");
    await expect(masthead).toContainText("Online ISSN 1938-1328");
  });

  test("the search box searches this journal, by a plain form", async ({ page }) => {
    await page.goto(`/journals/${CJTE}`);
    const box = page.getByRole("searchbox", { name: "Search this journal's articles" });
    await box.fill("posting");
    await box.press("Enter");
    await page.waitForURL(/\/journals\?/);
    const params = new URL(page.url()).searchParams;
    expect(params.get("journal")).toBe(CJTE);
    expect(params.get("q")).toBe("posting");
  });
});

test.describe("issue pages", () => {
  test("the issue names its journal, lists its articles and links back", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto(`/journals/${CJTE}/issues/vol-7-issue-2`);
    await expect(page.getByRole("heading", { level: 1 })).toHaveText("Volume 7, Number 2 (2025)");
    const article = page.getByRole("article");
    await expect(article.getByRole("complementary").getByRole("link", { name: "Cambodian Journal of Teacher Education" })).toHaveAttribute(
      "href",
      `/journals/${CJTE}`,
    );
    await expect(article.locator(`a[href="/journals/articles/${ARTICLE}"]`)).toBeVisible();
    await expect(
      page.getByRole("navigation", { name: "Older and newer issues" }).getByRole("link", { name: "All issues" }),
    ).toHaveAttribute("href", `/journals/${CJTE}/issues`);
  });

  test("the issue list has one row per public issue, under its year", async ({ page }) => {
    await page.goto(`/journals/${CJTE}/issues`);
    await expect(page.getByRole("heading", { level: 2, name: "2025" })).toBeVisible();
    await expect(page.locator(`article a[href="/journals/${CJTE}/issues/vol-7-issue-2"]`)).toHaveCount(1);
    // Published, but it holds no article.
    await expect(page.locator(`a[href="/journals/${CJTE}/issues/vol-7-issue-3"]`)).toHaveCount(0);
  });
});

/** The main page (redesign step 4): articles with filters, and the journals A to Z. */
test.describe("the main page", () => {
  const rows = (page: Page) => page.getByRole("region", { name: "Results" }).locator('h3 a[href^="/journals/articles/"]');

  test("a filter takes more than one value, and each count is the number of results", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.goto("/journals");
    const all = await rows(page).count();
    const types = page.getByRole("complementary", { name: "Filters" }).getByRole("group", { name: "Type" });
    const count = async (name: string) =>
      Number((await types.locator("label", { hasText: name }).innerText()).match(/(\d+)\s*$/)![1]);
    const reviews = await count("Review");
    const editorials = await count("Editorial");

    // click, not check: a tick made while the page starts is applied a moment later.
    await types.getByRole("checkbox", { name: "Review" }).click();
    await page.waitForURL(/type=review/);
    await expect(rows(page)).toHaveCount(reviews);
    await types.getByRole("checkbox", { name: "Editorial" }).check();
    await page.waitForURL(/type=review&type=editorial/);
    await expect(rows(page)).toHaveCount(reviews + editorials);

    await page.getByRole("link", { name: "Remove filter Type: Review" }).click();
    await expect(page).toHaveURL(/\/journals\?type=editorial$/);
    await expect(rows(page)).toHaveCount(editorials);
    await page.getByRole("link", { name: "Remove filter Type: Editorial" }).click();
    await expect(page).toHaveURL(/\/journals$/);
    await expect(rows(page)).toHaveCount(all);
  });

  test("a filter ticked before the script has loaded is still applied", async ({ page }) => {
    await page.setViewportSize({ width: 1280, height: 900 });
    await page.route("**/_next/static/chunks/**", async (route) => {
      await new Promise((resolve) => setTimeout(resolve, 1500));
      await route.continue();
    });
    await page.goto("/journals", { waitUntil: "commit" });
    const box = page.getByRole("group", { name: "Type" }).getByRole("checkbox", { name: "Editorial" });
    await box.click();
    expect(new URL(page.url()).search).toBe("");
    await page.waitForURL(/type=editorial/);
    await expect(box).toBeChecked();
  });

  test("links from before the redesign still select", async ({ page }) => {
    for (const query of ["journal=Journal%20of%20Chemical%20Education", "journal=journal-of-chemical-education"]) {
      await page.goto(`/journals?${query}&view=grid&sort=views`);
      expect(await rows(page).count()).toBeGreaterThan(0);
      for (const cite of await page.getByRole("region", { name: "Results" }).locator("cite").allTextContents()) {
        expect(cite).toBe("Journal of Chemical Education");
      }
      await expect(page.getByRole("link", { name: "Remove filter Journal: Journal of Chemical Education" })).toBeVisible();
    }
  });

  test("a DOI finds its article, as a number or as an address", async ({ page }) => {
    await page.goto(`/journals/articles/${ARTICLE}`);
    const doi = await page.locator('meta[name="citation_doi"]').getAttribute("content");
    for (const typed of [doi!, `https://doi.org/${doi}`]) {
      await page.goto("/journals");
      const box = page.getByRole("searchbox", { name: "Search articles" });
      await box.fill(typed);
      await box.press("Enter");
      await page.waitForURL(/[?&]q=/);
      await expect(rows(page)).toHaveCount(1);
      await expect(rows(page)).toHaveAttribute("href", `/journals/articles/${ARTICLE}`);
    }
  });

  test("the journals tab lists every journal with an article, A to Z", async ({ page }) => {
    await page.goto("/journals");
    await page.getByRole("navigation", { name: "View" }).getByRole("link", { name: /^Journals/ }).click();
    await expect(page).toHaveURL(/\/journals\?view=journals$/);
    const list = page.getByRole("region", { name: "Journals" });
    const names = await list.getByRole("heading", { level: 3 }).allTextContents();
    expect(names).toContain("Cambodian Journal of Teacher Education");
    expect(names).toEqual([...names].sort((a, b) => a.localeCompare(b, "en")));
    await expect(list.locator(`a[href="/journals/${CJTE}"]`)).toBeVisible();
    await expect(list.locator('a[href="/journals/ptec-working-papers"]')).toHaveCount(0);
  });

  test("only the plain list is for search engines", async ({ page }) => {
    await page.goto("/journals");
    await expect(page.locator('meta[name="robots"][content*="noindex"]')).toHaveCount(0);
    expect((await jsonLdNodes(page)).some((n) => n["@type"] === "CollectionPage")).toBe(true);
    for (const variant of ["view=journals", "access=open", "year=2025&year=2024"]) {
      await page.goto(`/journals?${variant}`);
      await expect(page.locator('meta[name="robots"]').first()).toHaveAttribute("content", /noindex, ?follow/);
      expect((await jsonLdNodes(page)).some((n) => n["@type"] === "CollectionPage")).toBe(false);
    }
  });

  test("on a phone the filters open above the list, and close back to their button", async ({ page }) => {
    await page.setViewportSize({ width: 375, height: 800 });
    await page.goto("/journals");
    const button = page.getByRole("button", { name: /^Filters/ });
    const panel = page.getByRole("complementary", { name: "Filters" });
    await expect(panel).toBeHidden();
    await expect(async () => {
      await button.click();
      await expect(panel).toBeVisible({ timeout: 1000 });
    }).toPass();
    await panel.getByRole("checkbox", { name: "Editorial" }).check();
    await page.waitForURL(/type=editorial/);
    await panel.getByRole("button", { name: /^Show \d+ article/ }).click();
    await expect(panel).toBeHidden();
    await expect(button).toBeFocused();
  });

  test.describe("without JavaScript", () => {
    test.use({ javaScriptEnabled: false });
    test("the filters are a form that can be sent", async ({ page }) => {
      await page.setViewportSize({ width: 375, height: 800 });
      await page.goto("/journals?q=e");
      const panel = page.getByRole("complementary", { name: "Filters" });
      const types = panel.getByRole("group", { name: "Type" });
      await types.getByRole("checkbox", { name: "Review" }).check();
      await types.getByRole("checkbox", { name: "Editorial" }).check();
      await panel.getByRole("button", { name: "Apply filters" }).click();
      await page.waitForURL(/type=review/);
      const params = new URL(page.url()).searchParams;
      expect(params.getAll("type")).toEqual(["review", "editorial"]);
      expect(params.get("q")).toBe("e");
      expect(await rows(page).count()).toBeGreaterThan(0);
    });
  });
});
