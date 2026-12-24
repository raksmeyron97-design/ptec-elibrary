# Journals redesign (2026-10, rebuilt 2026-12)

What the journal pages look like, where each part lives and which rules must
keep holding. The model underneath (Journal → Volume → Issue → Article) is in
`docs/JOURNALS-ARCHITECTURE.md`; the plan and the drawings are in
`docs/journals-redesign/` (`PLAN.md`, `API-PLAN.md`, `MOTION-PROMPT.md`,
`mockups/`).

The October version was a card layout with a masthead, side cards and a
completeness percentage. December replaced it with the calm system the book and
thesis pages use: one background, thin lines, no cards. The journal facts added
in October (0166) are unchanged.

## Owner decisions (2026-10-02)

1. **PTEC Library is an index of journals, never their publisher.** No
   editorial board, submissions or peer-review system here; the page links out
   to the publisher for policies (author guidelines, editorial board).
2. **No journal print runs in Koha**, so the page has no holdings block.
3. **Khmer titles of foreign journals stay, flagged as library translations.**
4. **Crossref and the ISSN Portal may prefill journal records.**
5. **PTEC research published elsewhere is recorded as article records.**

## Public pages

| Page | What it holds | Where |
|---|---|---|
| `/journals` | Photo header with one search box; the Articles tab: filters (PTEC authors, access, journal, year, type) beside one list; a line inviting staff to send in published work | `components/ui/journals/JournalsHero.tsx`, `components/ui/listing/{ListingHero,FilteredListing}.tsx` (shared with `/theses`), `lib/journals/listing.ts` |
| `/journals?view=journals` | The Journals tab: a plain A to Z list | `components/ui/journals/JournalIndex.tsx` |
| `/journals/<journal>` | Cover or navy plate and the website link on the left; title, current issue with its contents, all issues by year, about, PTEC authors, one Details table on the right | `JournalLayout.tsx`, `IssueToc.tsx` |
| `/journals/<journal>/issues`, and one issue | The same two columns; an issue shows its contents grouped by article type, with older and newer links | the same |
| `/journals/articles/<slug>` | Main button, Save, Share, Cite and "On this page" on the left; title, authors, citation, DOI, abstract, figures, tables, references, details, related articles on the right | `components/ui/publications/`, `components/ui/publications/article/` |

- Journal, issue and article share one grid: a 260px left column inside the
  site's container (`lg:grid-cols-[260px_minmax(0,1fr)]`).
- Section, heading, button and tab styles, the Details table, Cite and "On this
  page" are shared with the thesis pages: `components/ui/record/`.
- `/journals` filters are a plain GET form. A filter that takes several values
  repeats its parameter (`?year=2023&year=2021`). A filter with one value is
  hidden, and the counts and the results use the same predicate.

## Admin pages

| Page | What it does |
|---|---|
| `/admin/journals` | Names the missing facts of each journal. "Names to match" has two groups, each with its own fix: link the name, or edit the article |
| `/admin/journals/new` | Starts from the ISSN, shows what the registries returned, saves a draft |
| `/admin/journals/[id]` | One panel, English and Khmer side by side; publishing and missing facts on the right. `?tab=issues` lists the issues, and the chosen issue has its own address |
| `/admin/publications` | Article list with counts inside the status filter |
| `/admin/publications/new` | DOI first, then what Crossref returned, then the form |
| Article edit | Four tabs (details and authors; abstract and references; figures and tables; text and files), with publishing and the checks beside every tab |

## Rules that must keep holding

- **A label never promises what the file route refuses.** `articleAccess()`
  (`lib/publications/article-access.ts`) names one of four kinds (Open access,
  Read online here, At the publisher, Record only) and the one main action.
  Who may read or download is still decided by `lib/publications/access.ts`.
- **A Khmer title is a name of the journal only when the publisher uses it**
  (`title_km_source = 'official'`). `officialTitleKm()` /
  `translatedTitleKm()` in `lib/journals/types.ts` are the only readers: a
  translation (or an unstated source) is shown with a "Library translation"
  label and is never the H1, the `<title>`, a filter label or a JSON-LD
  `alternateName`.
- **Unknown is not false.** Every 0166 column is nullable or an empty array;
  the page hides a fact that is unknown. Only an `open` journal is claimed
  `isAccessibleForFree`.
- **An issue title that only restates its numbering is not shown**
  (`titleRestatesNumbering()`); the admin flags it as it is typed.
- **A DOI is a full `https://doi.org/` link** wherever an article is listed.
- **A reference number in the abstract is a link first.** With JavaScript it
  opens a small box with the full reference; without it, it still jumps to the
  reference list.
- **Article tables are plain text** (`publication_tables`, 0191;
  `lib/publications/tables.ts`). The server checks size and shape, cells are
  never HTML, the table is closed to public writes, and the CSV download is
  guarded against spreadsheet formulas. A figure or table needs an open licence
  or the publisher's permission; the form says so.
- **"Share with the national website" (`journals.share_national`, 0190) is off
  by default, only a librarian sets it, and nothing reads it yet** except the
  admin form.
- **Prefill is a suggestion.** `lookupJournal()` asks both registries through
  `lib/journals/lookup-server.ts` (fixed hosts, 8 s budget, "unavailable" kept
  distinct from "no record"); the form pre-ticks only values that fill an
  EMPTY field, and nothing is saved until the librarian saves. The ISSN in a
  request URL is rebuilt from parsed digits and a recomputed check digit,
  never copied from input (`issnForRequest()`).
- **One readiness function** (`lib/journals/readiness.ts`) drives both the
  editor's missing facts and the list's.
- **Table-of-contents order is curation.** `publications.issue_position` is set
  only by `set_issue_article_order()`: atomic, refuses a stale page, and
  excluded from `content_versions` like `featured_position`. A librarian's
  position outranks the printed order in `compareArticlesInIssue()`.
- **A refusal never uses SQLSTATE 40001** (0192). PostgREST repeats that code
  without a limit, so a stale save never answered. Refusals raise `P0001`.
- **Covers upload on save, never on pick**, to `publications/journals`; a failed
  upload keeps the existing cover.
- **The deploy window is safe.** Reads retry without the newer columns
  (`isMissingColumn()`); a save that sets a 0166 field before the migration
  lands says so (`errorSchemaPending`) instead of dropping it.
- **Motion answers an action.** `components/ui/journals/journal-motion.css`
  holds the public rules, starts nothing for readers who asked for less motion,
  and never makes the page's largest text transparent. It is imported by
  `app/globals.css`: as a stylesheet of its own it delayed the first paint by
  about 150 ms.

## Verification

- Unit: `lib/journals/*.test.ts`,
  `lib/publications/{access,article-access,article-layout,tables,tables-save,table-import,doi-article}.test.ts`,
  `lib/seo/{journal,publication}-seo.test.ts`,
  `lib/db/no-retryable-refusals.test.ts`,
  `components/ui/journals/journal-motion-css.test.ts`, and the component tests
  beside the parts.
- e2e: `e2e/journals.spec.ts`, `e2e/journal-article.spec.ts`,
  `e2e/journal-motion.spec.ts`.

## Planned, not built

- **The rest of the national website API.** Built: A, the corrected `/api/oai`
  feed (`docs/METADATA-EXPORTS.md`), and B, the share switch. Not built, and
  waiting for the Ministry's answers: C, the JSON API at `/api/v1`; D,
  reporting removed articles; E, the trial with the Ministry. See
  `docs/journals-redesign/API-PLAN.md`.
- **An issue section name of its own**, such as "Policy paper". Contents are
  grouped by the four article types in the database.
- **Filtering `/journals` in the database.** The page reads every published
  article and filters in memory: fine for hundreds, not for thousands.
- **Articles as web text**, with references, figures and tables inside it. The
  library stores the abstract and a PDF, so these sit under the abstract.
- **The admin "Authors and institutions" page.** It was never drawn. It keeps
  its old layout, English only, and its merge dialog still has a plain browser
  dropdown.
- **Adding Cambodian journals** is work for the library team, not code.
