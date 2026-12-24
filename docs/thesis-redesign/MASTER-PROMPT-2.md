# Master prompt: redesign the thesis pages, public and admin

Paste everything below the line into Claude Code, opened at the root of the `e-library-ptec` repo.
To continue later, paste it again and add one line, for example: "The mockup is approved. Do step 1." or "Step 1 is merged. Do step 2."

---

You are a senior full-stack engineer working on the PTEC e-Library (Next.js 16, Tailwind v4, next-intl EN/KM, Supabase). Bring the thesis pages, public and admin, to the same standard as the finished journal pages, **one step at a time**. **The mockup with sample data comes first (step 0). Write no app code until I say the mockup is approved.** Unless I name another step, do **step 0 only**, then stop and show me.

Pages in scope:
- `/theses/<slug>`, for example `/theses/quality-of-teaching-and-learning-21st-century-action-research-top-10-cohort-3-2024-2025`
- `/theses`, and the pages it leads to: `/theses/year/<year>`, `/theses/program/<program>`, `/theses/summary`
- `/admin/theses`, `/admin/theses/create`, `/admin/theses/edit/<id>`, `/admin/theses/manage-cohorts`

## Read first

1. `CLAUDE.md` and `AGENTS.md`. They win over this prompt on engineering rules. `AGENTS.md` may be untracked; read it from my main checkout.
2. `docs/JOURNALS-REDESIGN.md`: what was built for journals, where each part lives, and the rules behind it. **This is the design to match.**
3. `docs/thesis-redesign/MASTER-PROMPT.md` (untracked, in my main checkout): the earlier prompt for the thesis page, already built as `components/ui/theses/record/`. Its access, SEO and data rules still hold. Its narrow text widths do not: this prompt replaces them.
4. The code of the page you are changing, and the journal page that matches it (named in each step).
5. Admin steps: load the `admin-form-uxui` skill first.

**Visual reference.** For step 0: the built journal pages, run locally, and their drawings in `docs/journals-redesign/mockups/` (named in each step; `XKm` is the Khmer version of `X`). From step 1 on: the approved thesis mockup in `docs/thesis-redesign/mockups-2/`. Never copy a drawing's markup, inline styles or hex colours into the app, and never seed, hard-code or put its sample content in `messages/*.json`. If the mockup and a "Must not change" rule disagree, the rule wins. Tell me.

## Set up safely

1. Run `git status -sb`, `git worktree list` and `git fetch origin`. My checkout may be on another branch with untracked files of mine. Do not switch it, stash, clean, reset or delete anything in it. Leave other worktrees alone.
2. Work in a separate worktree, on a new branch from fresh `origin/main` for each step:
   `git worktree add .claude/worktrees/thesis-redesign -b redesign/theses-<step>-<name> origin/main`
   If that worktree exists from an earlier step, reuse it once its work is committed, and create the new branch there from `origin/main`.
3. `docs/thesis-redesign/` is untracked in my main checkout, so copy it to the worktree and commit it with step 0.
4. Run `npm ci` in the worktree. Copy the local env files it needs from my main checkout; never print or commit them. Use another port if 3000 is taken (`PORT=3100`).
5. **Before any test that writes data, check that the Supabase URL is a local one.** If it is not, do not write; tell me.
6. Check the step before is merged into `origin/main`. If it is not, stop and tell me. For step 1, check instead that I have said the mockup is approved, and bring the step 0 commit into the new branch if it is not on `origin/main` yet.

## Must not change

- **Addresses.** Every URL above, `/theses/<slug>/fulltext.pdf`, the 301 from a thesis id to its slug, the real 404s, and the `/km` versions. Old filter links with a single value (`program`, `faculty`, `cohort`, `year`, `author`, `advisor`, `keyword`, `q`, `sort`, `size`, `page`) still select the same theses.
- **Access.** Who may read or download is decided on the server: `lib/theses/access.ts`, `lib/theses/download-permission.ts` and the file routes. The page only draws the answer. A button never promises what the route refuses, including the Top 10 and library blocks. No file URL or storage key enters the page payload.
- **SEO.** `generateMetadata`, `thesisScholarMeta`, `thesisJsonLd`, `thesesCollectionJsonLd`, breadcrumbs, canonical and hreflang, the noindex rules for filtered lists, sitemap, and exactly one `PageJsonLd` per page. One `<h1>` per page.
- **Section ids** used by links and tests: `overview`, `abstract`, `contents`, `references`, `details`, `cite`, `related`, `thesis-access`.
- **Behaviour.** `ThesisViewPing`, `ThesisEditLink`, the reader, Save, Share, Cite, and the search log of the summary page.
- **Rendering.** What can be prerendered or cached stays so. Viewer state still arrives in the browser through `useThesisAccess`.
- **Data truth.** An unknown fact is hidden, never guessed. Counts come from `lib/collection-stats.ts` through `chooseCountLabel()`.
- **Words that carry a decision.** "Faculty / Major" stays worded as it is (`docs/PTEC-ENTITY-MAPPING.md`).
- **Names.** The `research_reports` table, the `research` permission resource and the `research/` upload folder keep their names.
- **Admin.** Permissions (`requireRouteAccess`, `CanDo`, `lib/admin/access-policy.ts`), autosave and draft restore, `validateThesisDraft` and `validateThesisPublish`, bulk actions, verification, CSV export, and the upload order. The edit page must still fail loudly when the file location cannot be read, because the form writes it back on save.
- **Database.** No migration is needed for this work. If you think one is, stop and ask me.

## Design rules

- **No cards on public pages.** One page background and thin `border-divider` lines. Only buttons, inputs, menus, dialogs and covers have a shape. No pills, stat tiles, shadows or gradients. Admin pages use one white panel per list or form.
- **Full width.** `page-container` on every public thesis page. Titles, Khmer title, abstract, keywords, lists and details reach its right edge, level with the menu above. No `max-w-*` or `ch` cap on them. I asked for this specifically.
- **Grid.** `lg:grid-cols-[260px_minmax(0,1fr)]`: the left column holds the filters on a list, and the cover, buttons and "On this page" on a thesis.
- **Colour.** Existing tokens only, no hex. Public pages work in dark mode.
- **Five text levels.** Page title 38–42px (about 28px on phones), section heading 26px, thesis title in a list 17–21px, body 15–17px, small text 13.5–14.5px. Nothing smaller on a public page.
- **Fonts, public and admin.** English titles Crimson Pro (`font-record`), English text Inter, all Khmer Hanuman. English words on a Khmer page keep the English font: use the existing `.journal-page` rule in `app/globals.css`; give it a neutral name shared by both if that is a small change. Do not change the global rule or load a new font.
- **Khmer.** Line height at least 1.6 for headings and 1.75 for text; no uppercase, no letter spacing, no clipped vowels. A thesis title keeps its own language on both sites, with the right `lang`.
- **Every dropdown is searchable.** `components/ui/search/SearchableSelect.tsx` with a label and translated search text. No native `<select>` stays on a thesis page.
- **One main button per page.** 44px on desktop, 48px on phones. A list row has no main button: its title is the link.
- **Focus.** `.focus-field` and `.focus-shell` only.
- **Reuse, do not copy.** `components/ui/record/`, `components/ui/books/listing/PhotoBand.tsx` and its hero styles, the filter column of `components/ui/journals/ArticleListing.tsx`, `components/admin/kit/`, and the admin journal styles in `app/(admin)/admin/(protected)/journals/_components/styles.ts`. If a journal part needs to serve theses too, move it to a neutral folder and prove the journal pages look the same.
- **Words.** Every string goes in both `messages/en.json` and `messages/km.json`.

## Steps: mockup first, then one branch and one pull request each

### Step 0. Mockup with sample data, no app code
Draw every screen first, so I can see and correct the design before anything is built.
- **Where:** standalone HTML files in `docs/thesis-redesign/mockups-2/`, plus an `index.html` that links to all of them. They open by double-click, with no server, database or build. Change nothing in `app/`, `components/`, `lib/`, `messages/` or `supabase/`.
- **Screens, each in English and Khmer, for desktop (1440px) and phone (390px):**
  1. Thesis page, plus its button area in all six states: sign in, profile incomplete, open, Top 10, library block, no file.
  2. Thesis list, plus the list with filters applied, with the phone filters open, and with no results.
  3. Year or programme page (one drawing serves both), and the summary page.
  4. Admin list, plus the list with theses ticked and "More filters" open.
  5. Admin form: the four tabs, a new empty thesis, and a thesis with missing items.
  6. Cohorts and years.
- **Sample data:** one small data file used by every screen, so the same thesis has the same facts everywhere. At least 12 theses with invented titles, people and numbers, clearly marked as samples: English and Khmer titles, one very long title, one with 20 authors, one with no cover, one with no file, one Top 10, drafts and waiting for review. Full enough that no screen looks empty. No real student or advisor names, and nothing read from the live database.
- **Look:** follow the design rules above. Copy the token values from `app/globals.css` into one shared mockup stylesheet, and use the site's real fonts.
- **It works like the page:** tabs, searchable dropdowns, "and 17 more", filters on a phone, and "Save" states respond to a click and to the keyboard. Links go between the screens.
- **Check** every screen in a browser at both sizes: no sideways scroll, no cut Khmer vowels, content reaching the right edge, nothing overlapping. Fix what you find.
- **Then stop.** Give me the path of `index.html`, screenshots of the main screens in both languages, and the choices you want me to confirm, at least these two: removing the grid view, and moving Cite, Share and Download from each list row to the thesis page. Correct the mockup until I say it is approved. Steps 1 to 6 follow the approved mockup, even where it differs from the text below; update the text when it does.

### Step 1. The thesis page
**Match:** the article page, `components/ui/publications/article/`. **Drawings:** `Article`, `ArticleKm`, `PhoneArticle`.

The page already has the right structure. This step finishes it; do not rebuild it.
- Remove the width caps: `max-w-[34ch]` and `max-w-[48ch]` in `ThesisTitleBlock.tsx`, `max-w-[68ch]` (twice) in `AbstractBlock.tsx`, and any other in the right column. `CitePanel.tsx` is shared with journals: leave its look there unchanged.
- Give titles, section headings, tabs, authors, keywords, references and Details the same sizes and spacing as the article page. English words inside Khmer headings keep the English font.
- Many authors: the example above has 20. Keep today's short line ("and 17 more", `AuthorByline.tsx`), opening in place, with all names in the HTML.
- Table of contents: one row per entry, page number aligned right, reaching the right edge.
- References: numbered, the DOI as a full `https://doi.org/…` link and a Google Scholar link where the text allows it. References are one text field, so do not guess structured parts from them.
- Left column: cover, one main button, one sentence on what this reader may do, Save, Share, Cite, "On this page". Test all of: sign in, profile incomplete, open, Top 10, library block, no file.
- Phone: title, then the button, then section tabs that stay at the top, and the bottom dock as today.

### Step 2. The thesis list
**Match:** `/journals`, `components/ui/journals/{JournalsHero,ArticleListing}.tsx`. **Drawings:** `Main`, `MainKm`, `PhoneKhmer`.

Today this page has an uppercase line, a second search window ("Advanced search"), a filter box, keyword pills, and a card per thesis with up to five actions.
- Short photo header with one search box, as a plain GET form. Start with `public/home/graduation-reports.webp`; if it does not suit a wide header, choose another from `public/home/` and tell me which. Not the journals photo.
- Filters on the left: programme, faculty / major, cohort, academic year, and "PDF in the library". Keep the counts, and show a filter only when it can narrow the list. A filter may take several values. Author, advisor and keyword have too many values for a column: use a searchable dropdown for each, or show them only as a removable applied filter when a link sets them. Then remove the "Advanced search" window, but only once everything it could do is still possible.
- One list with thin lines. Each row: title in its own language, authors, one line with cohort, faculty / major and year, advisor, two lines of abstract, and a quiet Save. Views and downloads stay as small text. Cite, Share and Download live on the thesis page. The row's Download button today can offer a file the server refuses, such as a Top 10 thesis.
- The row prints "Cohort 3" in English on the Khmer page. Translate it.
- One list view. Remove the grid: most theses have no cover. An old `?view=grid` link shows the list.
- Sort is a searchable dropdown. Applied filters can be removed one by one. The filters work without JavaScript, and on a phone they open above the list.
- Keep the intro text and the links to year and programme pages, as quiet lines.
- Test: no results, one thesis, many pages, a database error.

### Step 3. Year, programme and summary pages
**Match:** step 2 and the issue pages. **Drawings:** `Issue`, `Journals`.
- `/theses/year/<year>` and `/theses/program/<program>` (`ThesisBrowseView.tsx`): full container width, the row from step 2, no boxes, still server-rendered with every thesis as a plain link.
- `/theses/summary`: keep its purpose, one index grouped by year and cohort. Replace the four stat tiles with one line of text, and the four native `<select>` in `SummaryToolbar.tsx` with `SearchableSelect`. It must still work as a form without JavaScript.

### Step 4. Admin thesis list
**Match:** `/admin/publications`, `ArticleList.tsx`. **Drawings:** `AdminArticles`, `AdminArticlesKm`, `PhoneAdmin`.

Today: four stat cards, a coverage box, a search bar, a filter bar with a second filter window, and a twelve-column table.
- Header with one main button, "New thesis". Under it search, status, programme and sort, with the counts inside the status dropdown. The other filters (cohort, year, files, details, Khmer and contents) stay behind one "More filters" button.
- Replace the stat cards and the coverage box with one short "Needs work" line that links to waiting for review, missing details, and missing Khmer or contents. The numbers use the same rules as the lists they open.
- Fewer columns: checkbox, title with authors and cohort, status, what is missing **by name** instead of a score, downloads and access, updated, actions. "View" and "Edit" as words; the rest in the menu. No row that expands.
- Bulk actions appear only when something is ticked. Deleting asks first and names what is deleted.
- Phone: one readable row per thesis with the same actions.

### Step 5. Admin thesis form
**Match:** the article editor, `app/(admin)/admin/(protected)/publications/_components/workspace/`. **Drawings:** `AdminArticleEdit`, `AdminArticleText`, `AdminArticleFiles`, with their `Km` versions.

Today: seven tabs, and publishing hidden in the last one.
- Four tabs: **Details and people** (titles, type, language, programme, cohort, year, authors, advisors, dates) · **Abstract, contents and references** · **Files** (PDF, cover, extra files, licence) · **Access and checks** (verification, download access, open access, search settings).
- Beside every tab, on the right: status, Save, Publish, and the missing items by name. Each one opens the right tab and field.
- English and Khmer title, and English and Khmer abstract, side by side on desktop.
- The verification, download access and open access parts save through their own actions. Keep them visibly separate from what Save saves.
- A new thesis starts calm: nothing is red before the person tries to publish.
- Replace the native `<select>` in `ContentsEditor.tsx`. The status badge in the edit page heading is hard-coded English (`STATUS_LABELS`): translate it.
- `ThesisForm.tsx` is about 900 lines. Change its layout without changing what is saved. Write tests first that every field loads, autosaves, restores and saves.
- Cohorts and years (`ManageCohortsClient.tsx`, over 1,000 lines): programmes on the left, the chosen programme's cohorts and years on the right, with its own address. If this makes the step too large for one review, propose a separate step 5b before you start.

### Step 6. Motion and clean-up
- Same motion as the journal pages (`components/ui/journals/journal-motion.css`, `docs/journals-redesign/MOTION-PROMPT.md`): short, only as an answer to an action, nothing for readers who asked for less motion, and never on the page's largest text at first paint. Share the rules; do not write a second set.
- Remove what nothing uses any more, and prove it with a search. `components/ui/theses/ThesisFilters.tsx`, `ThesisTabs.tsx` and `BookmarkButton.tsx` in that folder already look unused: check before removing, together with the unused messages.
- Write `docs/THESES-REDESIGN.md` in the style of `docs/JOURNALS-REDESIGN.md`, and update the thesis lines in `CLAUDE.md`. List anything in this prompt that was not built.

## Checks for steps 1 to 6

1. `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npm run lint`, `npx vitest run`, `npm run build`.
2. `npx playwright test e2e/thesis-record.spec.ts e2e/thesis-redirect.spec.ts e2e/page-alignment.spec.ts e2e/overflow.spec.ts e2e/resource-stats.spec.ts`. Add `e2e/journals.spec.ts` and `e2e/journal-article.spec.ts` when a shared part changed. Update a layout check when the layout changed on purpose. Never remove or loosen a check on access, addresses, Scholar tags or structured data. Add an e2e file for the list in step 2.
3. Use the `run-e-library-ptec` skill to look at the changed pages in English and Khmer at 375, 768, 1024 and 1440px, public pages also in dark mode. Put them beside the approved mockup and fix the differences.
4. Try: a Khmer-only title, a very long title, 20 authors, no abstract, no cover, no file, no references.
5. Use every control by keyboard only. No sideways scroll at any width.
6. After a failure, re-run only what failed while you fix it.

If a check cannot run on this machine, say which one and why. Do not report it as passed.

## Finish each step

Commit with a clear message, then stop and give me:
- what changed, in a few lines, and before and after screenshots of the main pages in both languages;
- the result of each check;
- anything you decided yourself, and any question for me.

Do not push, open a pull request, merge, deploy or start the next step until I say so.

Start now: read the documents, check the git state, tell me in a few lines how you will draw step 0, and then do it. Do not start step 1.
