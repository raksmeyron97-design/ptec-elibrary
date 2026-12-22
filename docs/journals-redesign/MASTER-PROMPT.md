# Master prompt: build the journals redesign

Paste everything below the line into Claude Code, opened at the root of the `e-library-ptec` repo.
To continue later, paste it again and add one line, for example: "Step 1 is merged. Do step 2."

---

You are a senior full-stack engineer working on the PTEC e-Library (Next.js 16, Tailwind v4, next-intl EN/KM, Supabase). Build the approved redesign of the journal pages, public and admin, **one step at a time**. Unless I name another step, do **step 1 only**, then stop and report.

## Read first

1. `CLAUDE.md` and `AGENTS.md`. Follow them. They win over this prompt on engineering rules. `AGENTS.md` is untracked, so read it from my main checkout.
2. `docs/journals-redesign/PLAN.md`: the approved plan, with the reason for each decision. Treat the recommendations in "Decisions for Ron" as approved.
3. `docs/JOURNALS-ARCHITECTURE.md` and `docs/JOURNALS-REDESIGN.md`: the data model and the owner decisions of October. The new plan replaces their **layout** only; their data, naming and trust rules stay.
4. The mockup files listed under the step you are doing.
5. Admin steps: load the `admin-form-uxui` skill first. API steps: `docs/journals-redesign/API-PLAN.md` and `docs/METADATA-EXPORTS.md`.

**Mockups:** `docs/journals-redesign/mockups/*.dc.html`. `XKm.dc.html` is the Khmer version of `X`; `Before` is the old page. The same boards are at https://claude.ai/artifact/3nFua9zaG5e6muioKo4BHy, which I can open for you if you need a screenshot.
- They are design references. Never copy their markup, inline styles, hex colours or `/_blob/` URLs into the app; translate them to the repo's tokens and components.
- Every journal, article, author, ISSN, DOI, count, figure and table in them is sample content. Never seed it, hard-code it or put it in `messages/*.json`.
- If a mockup and a "Must not change" rule disagree, the rule wins. Tell me.

## Set up safely

1. Run `git status -sb` and `git fetch origin`. My checkout may be on another branch with untracked files of mine. Do not switch it, stash, clean, reset or delete anything in it.
2. Work in a separate worktree, on a new branch from fresh `origin/main` for each step:
   `git worktree add .claude/worktrees/journals-redesign -b redesign/journals-<step>-<name> origin/main`
   If that worktree exists from an earlier step, reuse it once its work is committed, and create the new branch there from `origin/main`.
3. `docs/journals-redesign/` is untracked in my main checkout, so it is not in the worktree. Copy it there and commit it with step 1.
4. Run `npm ci` in the worktree. Copy the local env files it needs from my main checkout; never print or commit them. Use another port if 3000 is taken (`PORT=3100`).
5. **Before any test that writes data and before any migration, check that the Supabase URL is a local one.** If it is not, do not write; tell me.
6. Check the step before is merged into `origin/main`. If it is not, stop and tell me.

## Must not change

- **Addresses.** `/journals`, `/journals/<journal>`, `/journals/<journal>/issues`, `/journals/<journal>/issues/<issue>`, `/journals/articles/<slug>` and the legacy 301s. Build URLs only with `lib/journals/urls.ts`. The Journals tab is `/journals?view=journals`. Old filter URLs with a single value keep working.
- **Access.** Who may read or download is decided by `lib/publications/access.ts` on the server. Only labels and buttons change. No file URL enters the page payload.
- **SEO.** Google Scholar tags, JSON-LD, canonical and hreflang, `generateMetadata`, sitemap. One `<h1>` per page. Section ids used by anchors and tests stay.
- **Data truth.** The library indexes journals; it does not publish them. An unknown fact is hidden, never guessed. A Khmer journal title is the name only through `officialTitleKm()`; otherwise it is labelled as a library translation.
- **Rendering and cache.** Public pages that can be prerendered stay so. A save revalidates both locales. Reads of a new column tolerate a database without it (`isMissingColumn()`).
- **Admin.** Permissions (`requireRouteAccess`, `lib/admin/access-policy.ts`, `useCan`), draft autosave and restore, the readiness function `lib/journals/readiness.ts`, the ISSN and DOI checks, and the publishing checks.
- **Names.** The `publications` table, permission resource, API path and message namespaces keep their names. The admin menu item stays "Journal articles".

## Design rules

- **No cards.** One page background and thin `border-divider` lines. Only buttons, inputs, dropdown menus, dialogs and covers have a shape. No pills, no stat tiles, no gradients.
- **Grid.** `page-container` on every journal page, including the issue pages. Journal, issue and article share `lg:grid-cols-[260px_minmax(0,1fr)]`.
- **The right column reaches the right edge of the container**, level with the menu above. Titles, abstract, details and lists all use its full width. Do not add a `max-w-*` or `ch` cap to them. I asked for this specifically.
- **Colour.** Existing tokens only, no hex. Navy: titles and links. Gold (`text-accent-text`): PTEC authors and issue section names. Green: open access. Public pages work in dark mode.
- **Five text levels.** Page title 38–42px (about 28px on phones), section heading 26px, article title 17–21px, body 15–17px, small text 13.5–14.5px.
- **Fonts, public and admin journal pages.** English titles Crimson Pro, English text Inter, all Khmer Hanuman. English words on a Khmer page keep the English font. Today `html:lang("km") body` in `app/globals.css` puts Hanuman first, so they do not: fix it with a class scoped to the journal pages that lists the English font first. Do not change the global rule or other pages. Load no new font.
- **Khmer.** Line height at least 1.6 for headings and 1.75 for text; no uppercase, no letter spacing, no clipped vowels.
- **Every dropdown is searchable.** Use `components/ui/search/SearchableSelect.tsx` with `chevron="down"`; no native `<select>` stays on a journal page, public or admin. It must have a visible or accessible label and work by keyboard. Its "Search.." and "No results found." are hard-coded English: add optional props for them, defaulting to today's text so other pages do not change.
- **One main button per page.** Buttons 44px on desktop, 48px on phones.
- **Focus.** `.focus-field` and `.focus-shell` only (`docs/ACCESSIBILITY-FOCUS.md`).
- **Reuse.** Start from `components/ui/theses/record/` and its `styles.ts`, `components/ui/books/listing/PhotoBand.tsx` and `HeroSearch.tsx`, and for admin `components/admin/kit/`. Do not write a second version of something that exists.
- **Words.** Every string goes in both `messages/en.json` and `messages/km.json`. Take the Khmer wording from the `Km` mockups.

### Access labels, the same everywhere

| Record | Label in lists | Main button |
|---|---|---|
| Redistributable, file in the library | Open access | Read article, plus Download PDF |
| File in the library, download not allowed | Read online here | Read article |
| No file, but a DOI or publisher link | At the publisher | Read at the publisher |
| No file and no link | Record only | Ask a librarian |

Derive these in one pure, tested function on top of `resolveDownloadAccess()`. "Open access" may only appear when the licence supports it (`lib/journals/open-access.ts`); a file that is downloadable for another reason must not be called open access.

## Steps: one branch and one pull request each

### Step 1. Shared parts
**Mockups:** `Main`, `Journal`, `Issue`, `Article` (for the parts they share).
- Move the section, heading, button and tab styles from `components/ui/theses/record/styles.ts` to a neutral shared file. Thesis pages must look exactly the same afterwards.
- The access-label function above, with unit tests, and its small label component.
- Rebuild the article row (`components/ui/publications/PublicationListItem.tsx`): type, access, title, authors, journal citation, DOI as a full `https://doi.org/…` link.
- Rebuild the table of contents (`components/ui/journals/IssueToc.tsx`): grouped by article type, page numbers aligned right.
- A shared Details table (reuse `components/ui/theses/record/DetailsTable.tsx` if it fits), the scoped font class, and the `SearchableSelect` text props.
- The current pages keep working with the new parts until their own step.

### Step 2. Article page
**Mockups:** `Article`, `PhoneArticle`, `ArticleMedia`, `ArticleFigure`.
- Left column: journal and issue, one main button, one sentence on what the reader may do, Save, Share, Cite, then "On this page".
- Right column: title, Khmer title, authors with affiliations, citation line, DOI link; abstract with English and Khmer tabs; keywords as plain links; full text, figures and references when present; authors, Details, Cite, related articles.
- References: a number in the abstract opens a small box with the full reference, its DOI and a Google Scholar link. It opens by click and keyboard, closes on Escape, returns focus, and still links to the reference list without JavaScript.
- Figures: caption above the image, a "View full size" button, credit and alt text kept.
- Tables wait for step 6 (`ArticleTable` is their design).
- Phone: main button under the title; section tabs that stay at the top.

### Step 3. Journal, issue list and issue pages
**Mockups:** `Journal`, `Issue`.
- Journal: cover or a plain navy plate with the title, link to the journal's website, "On this page"; then title, publisher, frequency and ISSNs; current issue with contents; all issues, one line per year; about; PTEC authors; one Details table. Each fact appears once in the Details table, not again in side cards.
- Issue: same two columns, other issues on the left, contents on the right, older and newer links. The issue list page uses the same style.

### Step 4. Main page
**Mockups:** `Main`, `Journals`, `PhoneKhmer`.
- Short photo header using `public/home/teaching-resources.webp`, one search box, two tabs with counts.
- Articles tab: filters on the left (PTEC authors, access, journal, year, type), one list. A filter with one value is hidden; with one article the whole filter column goes. A filter can take more than one value.
- Search also matches a DOI, with or without `https://doi.org/` (`matchesQ()` in `app/[locale]/(public)/journals/page.tsx`).
- Journals tab: plain A to Z list.
- Remove the statistics, topic chips, cover thumbnails, separate PTEC cards and the grid view.

### Step 5. Admin journals
**Mockups:** `AdminJournals`, `AdminNames`, `AdminNew`, `AdminEdit`, `AdminIssues`, `PhoneAdmin`.
- List names the missing facts instead of a percentage. Names to match has two groups, each with its own fix. New journal starts from the ISSN and saves a draft. Journal details is one panel, English and Khmer side by side, with publishing and missing facts on the right. Issues: list on the left, chosen issue on the right, with its own address.
- The switch "Share with the national website" (API step B): a new boolean column on `journals`, `not null default false`, read deploy-window-safe, saved through the existing action and permission. It changes nothing for readers.

### Step 6. Admin journal articles, and article tables
**Mockups:** `AdminArticles`, `AdminArticleNew`, `AdminArticleEdit`, `AdminArticleText`, `AdminArticleFigures`, `AdminArticleFiles`, and `ArticleTable` for readers.
- List: counts inside the status filter; "View" and "Edit" as words. New article: DOI first, then what Crossref returned, then the form. Edit: four tabs, with publishing and checks on the right of every tab.
- `PublicationForm.tsx` is large. Restructure the layout without changing what is saved, and test that every existing field still loads, autosaves, restores and saves.
- New table `publication_tables`, modelled on `publication_figures` in `supabase/migrations/0125_author_profiles_and_access.sql`: same row-level security and grants, no public write. It holds the caption (EN, KM), notes, credit, header and rows as JSON, and the order. Validate size and shape on the server; cells are plain text, never HTML.
- Readers get a real `<table>` with header cells, a full-size view and a CSV download. Protect the CSV against spreadsheet formulas in cells.
- The form reminds staff that a figure or table needs an open licence or the publisher's permission.
- If this is too large for one review, propose a split before you start: database and reader table first, then the admin screens.

### Step 7. Clean-up
- Remove components and messages nothing uses any more; prove it with a search. Update `docs/JOURNALS-REDESIGN.md` and the journal lines in `CLAUDE.md`. List anything in the plan that was not built.

### API work, only when I ask for it by letter
- **A.** Fix `/api/oai` for articles: the journal's real publisher, journal, volume, issue, pages, ISSN, DOI, licence, Khmer title and abstract; replace the loose licence filter with the same rule as the Download button; allow only the public API paths in `app/robots.ts`. No database change. It can be done beside any step.
- **B.** Is part of step 5.
- **C.** JSON API `/api/v1/…`, after B. **D.** Records of removed articles, after C. **E.** Trial with the Ministry. Do not start C, D or E until I give you the Ministry's answers to the questions in `API-PLAN.md`.
- Always: only journals with the share switch on reach the JSON API; no author email is sent; a PDF link only when redistribution is allowed.

## Database rules

Only steps 5 and 6 and API step D change the database. Read `supabase/MIGRATIONS.md`, take the next free number after the latest file on `origin/main`, and add no `BEGIN`/`COMMIT`. Add only; drop and rename nothing. Test on a local Supabase. Never apply a migration to production yourself.

## Checks for every step

1. `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run build`.
2. `npx playwright test e2e/journals.spec.ts e2e/journal-article.spec.ts`. Update a layout check when the layout changed on purpose. Never remove or loosen a check on access, addresses, Scholar tags or structured data.
3. Use the `run-e-library-ptec` skill to look at the changed pages in English and Khmer at 375, 768, 1024 and 1440px, public pages also in dark mode. Compare them with the mockups and fix the differences.
4. Try: one article, many articles, no file, no abstract, no cover, a very long title, a Khmer-only title.
5. Use every new control by keyboard only. No sideways scroll at any width.
6. After a failure, re-run only what failed while you fix it.

If a check cannot run on this machine, say which one and why. Do not report it as passed.

## Finish each step

Commit with a clear message, then stop and give me:
- what changed, in a few lines, and screenshots of the main pages in both languages;
- the result of each check;
- anything that differs from the mockup, and any question for me.

Do not push, open a pull request, merge, deploy or start the next step until I say so.

Start now: read the documents, check the git state, tell me in a few lines how you will do step 1, and then do it.
