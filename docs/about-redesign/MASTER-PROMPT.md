# Master prompt: Redesign the About section (7 pages)

Paste everything below the line into Claude Code, opened at the root of the `e-library-ptec` repo.

---

You are a senior frontend engineer working on the PTEC e-Library (Next.js 16 App Router, Tailwind v4 tokens in `app/globals.css`, next-intl EN/KM). Read `CLAUDE.md` and `AGENTS.md` first and follow them.

## Goal

Redesign the About section so it looks calm, modern and professional. Today the pages use too many decorative shapes: a dark gradient hero, icon tiles, nested rounded cards with shadows, coloured notice boxes, uppercase tracking labels, and card grids that repeat the same facts. Replace them with one background, thin divider lines, strong typography and a small, consistent PTEC navy and gold accent.

Change **layout and styling**, plus content structure where this prompt says so. Keep data fetching, SEO, JSON-LD, i18n and accessibility behaviour working as they do now.

- **Approved design (desktop + mobile boards for every page):** https://claude.ai/artifact/Q17VxULsXgBiTKZwugsq74
- **Local copy of the mockup markup and photos:** `docs/about-redesign/mockups/` (one desktop + one `*Mobile` file per page) and `docs/about-redesign/photos/`. The `.dc.html` files are design references only. They use inline styles and `/_blob/` image URLs, so read them for structure, spacing and copy. Do not copy them into the app.
- **Visual consistency:** match the book detail page redesign that is already merged (`app/[locale]/(public)/books/[slug]/page.tsx`): hairline sections, the "On this page" rail and the button styles.

| Page | Route | Main file |
|---|---|---|
| About (landing) | `/about` | `app/[locale]/(public)/about/page.tsx` |
| Our Journey | `/about/our-journey` | `.../about/our-journey/page.tsx` |
| Library Rules | `/about/rules` | `.../about/rules/page.tsx` |
| Library Timings | `/about/timings` | `.../about/timings/page.tsx` |
| Library Collection | `/about/collection` | `.../about/collection/page.tsx` |
| Library Team | `/about/team` | `.../about/team/page.tsx` |
| Library Committee | `/about/committee` | `.../about/committee/page.tsx` |

Shared code lives in `components/about/*` (`AboutPageShell`, `AboutSubNavigation`, `primitives.tsx`, `actions.tsx`, `PeopleRoster`, `CommitteeOrgChart`, `CommitteeGroupCards`, `JourneyTimeline`, `WeeklyHoursTable`, `LibraryOpenStatus`, `DdcExplorer`, `DdcTable`, `RulesAudienceTabs`) and `lib/about/*`, `lib/team/*` and `lib/committee/*`.

## Design system (applies to every page)

**Colour.** Use the existing tokens only. Do not add new colours and do not hard-code hex values, because dark mode must keep working.
- Page background `bg-bg-body`. Surfaces `bg-bg-surface` only where the design shows a white band or panel.
- Divider lines `border-divider`. Table row lines use a lighter divider. Outlined buttons use `border-border-strong`.
- Text: headings `text-text-heading`, body `text-text-body`, muted `text-text-muted`.
- **PTEC navy** (`text-brand` / `bg-brand`): page titles, section headings, item subtitles (people's names, rule names, goals, timeline titles), links and the single primary button.
- **PTEC gold** text uses the existing `--ptec-accent-text` token (gold-700, dark-mode aware). It colours **the key word of each page title** (Library *Rules*, Library *Timings*, Our *Journey*, Library *Collection*, Library *Team*, Library *Committee*), item numbers (01, 02, 1., 2.), small role labels and the highlighted phrase in quotes. The mockup used #A6820E. Use the token instead, because it has better contrast.
- **Gold rule:** a 24×2px line in `--ptec-accent` sits before each eyebrow label. It is the only decorative shape.
- **Status colours:** `text-success` for "Open", `text-danger` for "Closed" and "Serious breach". Show these as text plus a small 8px dot, never as a filled badge.
- **Navy band:** the PTEC Library Press band on `/about` uses `bg-plate` with light text.

**Type.** Use the fonts the site already loads in `app/fonts.ts`. Do not add Kantumruy Pro: the mockup used it only as a stand-in for the Khmer body font.
- English headings, page titles and big figures: Crimson Pro through `font-serif` / `font-record`. `--font-record` already falls back to Hanuman, so a Khmer heading renders in Hanuman.
- English body: Inter (`font-sans`). Khmer body and Khmer names: Hanuman (`font-kh` / `font-khmer-serif`).
- Sizes on desktop / mobile: H1 56 / 38px, weight 700, leading 1.1. H2 28 / 23px, weight 600. Item titles 16–17px, weight 600. Body 16 / 15px with leading 1.75–1.8. Muted meta 13px.
- **Khmer rules (must pass in `/km`):** Khmer headings get `leading-[1.5]` or more and no negative tracking. Khmer body gets leading of at least 1.8 (`.about-copy` already does this, so reuse it). Remove every `uppercase tracking-*` label, because uppercase does nothing for Khmer and the tracking breaks clusters.
- Each page shows its Khmer title under the English H1 in Hanuman (and the English title under the Khmer one in `/km`). Keep `BilingualTitle` / `LanguageAwareText` for this.

**Shape.**
- Radius 8px on buttons and panels, 10–12px on photos, full circles only for avatars. Remove 14 / 16 / 20 / 28px radii and `rounded-2xl` cards.
- No shadows except on photos (optional, very soft). No coloured shadows, no gradients and no hover lift.
- Remove the icon-in-a-tinted-square tiles everywhere. Use small inline stroke icons (16px) only where they carry meaning: check / no for conduct, pin, phone, print and arrows.
- **Buttons:** one filled primary (`bg-brand`) per view, plus outlined secondaries and text links with an arrow. Height 44px on desktop and 48px on mobile.

**Layout of the 6 sub-pages** (everything except `/about`):
- No dark hero. Show a breadcrumb (small muted text), then a two-column grid inside `max-w-[1200px]`: `lg:grid-cols-[220px_minmax(0,800px)] justify-center gap-[72px]`.
- **Left `<aside>`, `lg:sticky lg:top-6 self-start`:**
  - "About the library", the list of the 6 About pages. The active page gets a 2px brand left border; the others get a 1px divider border. This replaces the horizontal pill sub-navigation and the "More about the library" card grid at the bottom of each page.
  - Then a hairline, and "On this page" with links to the page's section ids. Highlight the current one with an IntersectionObserver (a small client island). Keep it light.
- **Right column:** eyebrow (gold rule + brand text, 13px semibold), H1 with the gold key word, Khmer title, an 18px intro, the action row, and an optional muted meta line (for example "Last reviewed 29 July 2026 · Policy version 1.0"). Then sections separated by `border-t border-divider pt-10 mt-12`. There are no cards.
- **Bottom:** a Previous / Next pager with a hairline above it (keep `aboutPager`).
- **Mobile (< lg):** a white header area holds a full-width "About / {current page} ▾" page-switcher button that opens the existing About nav. Then the title block and full-width stacked buttons. Then a sticky, horizontally scrollable section tab bar with an underline for the active tab. Sections stack with 28px gaps. Touch targets are at least 44px.
- Refactor `AboutPageShell` to render this layout. Keep its public API where possible, so the page files only change their content.

## Page-by-page

### `/about` (landing): a full-width page, not the sub-page shell
1. **Hero:** a white band in two columns. On the left: eyebrow "About the library", the Khmer college library name in Hanuman, the H1 "The heart of learning and research for **teacher education**" (the last two words in gold), the DERL line ("The library of Phnom Penh Teacher Education College, run by the Department of Educational Research and Library (DERL). We build a research and reading culture for the future."), the primary "Browse the e-Library" and secondary "Plan your visit" buttons, and a live status line (dot + "Open today 7:00 AM – 5:00 PM · Toul Kork campus"). Reuse `lib/about/status.ts`. On the right: a photo collage (one wide photo on top, two below) plus a caption.
2. **Figures band:** 4 serif navy numbers separated by vertical hairlines: titles, physical copies, digital resources (live count) and "30+" PTEC Library Press titles. Read these from `lib/about/content.ts` and the catalogue counts. Never hard-code a number that is already in data.
3. **Vision / Mission:** two columns. The vision is a large serif navy statement with "innovation" in gold. Show the Khmer line under each in Hanuman.
4. **Core values:** the heading on the left; on the right, a 2-column list of the 6 values with gold numbers 01–06, the English value in serif navy and the Khmer value below it.
5. **Services:** 7 services in a 3-column list with hairlines, each with a navy title, one line of description and an optional text link (Borrowing rules, Opening hours, Browse the e-Library).
6. **PTEC Library Press band:** a full-width navy band with a **locked (parallax) background photo** of students in the library (`students.jpg`).
   - Background: `bg-plate` plus the photo under a navy gradient overlay (97% on the text side, about 78% on the photo side), `background-size: cover` and `background-attachment: fixed` on desktop, so the photo stays still while the page scrolls over it. Fall back to `background-attachment: scroll` and a flat 88–95% overlay below `lg` (iOS ignores `fixed`) and under `prefers-reduced-motion: reduce`. Light text must keep at least 4.5:1 contrast.
   - Left column: gold-rule eyebrow "PTEC Library Press", H2 44px / 30px "Publishing the college’s own **research**" (white, with "research" in light gold), the paragraph (max 480px), a hairline, then the two figures in light gold separated by a vertical hairline ("30+" instructor titles, "4" bulletin titles), then one white button "Browse Press titles →" (full width on mobile).
   - Right column: a photo mosaic with a fixed height (540px desktop, 320px mobile), 2 columns × 2 rows, gap 16px (10px mobile). The tall left tile spans both rows and is `policy-books.jpg` (library staff holding Action Research Vol. 4 and 5). The two right tiles are Action Research Series Vol. 3 and the Reading Day book table (`books.jpg`). Every tile is `object-cover` with a 12px radius and a 1px white/14% border, so all edges line up. Add a short caption under the mosaic.
   - **Scroll animation:** the text column and each tile fade up 36px as they enter the viewport. Use CSS scroll-driven animation (`animation-timeline: view()`, range `entry 5% cover 30%`) inside `@supports`, or a small IntersectionObserver client island as the fallback. Stagger the tiles by about 80ms. Turn it off entirely under `prefers-reduced-motion`. Content must be fully visible with JavaScript off.
7. **Latest from DERL:** 3 items (photo 4:3, gold category label, navy title), newest first: "The 6th Annual Education Conference and Fair" (7 December 2026), with the theme in English and Khmer as in the mockup; "Presenting the PTEC e-Library and the KruPlan AI lesson planner" (December 2026); and "PTEC Library at the launch of Cambodia’s Teacher Policy 2026" (13 November 2026, photo `policy-visitors.jpg`), with the line "At the National Institute of Education, with the Teacher Reform Journey Report." and the Khmer title «ប្រកាសដាក់ឱ្យអនុវត្តគោលនយោបាយស្ដីពីគ្រូបង្រៀនឆ្នាំ២០២៦ និងផ្សព្វផ្សាយរបាយការណ៍កំណែទម្រង់គ្រូបង្រៀន» នៅវិទ្យាស្ថានជាតិអប់រំ. This replaces the older Reading Day item. Add "Follow DERL on Facebook" as a text link. Keep these items in a typed array in `lib/about/content.ts` for now, so they can move to the CMS later.
8. **Explore:** the 6 About pages as a 3-column list (serif navy title, one line and a gold arrow).
9. **Visit us:** a white band with the address, phone and hours, plus the Directions and Call buttons.

### `/about/our-journey`
Sections: How the library began (prose + "Institutional context"); Achievements as a 2×2 grid with hairline tops, where the "30+" figure is in serif navy; Timeline as rows with the year in serif gold-navy, the title and the text, and the last row muted ("More milestones will be added…"); Where the library is heading, with a large serif quote with "fully online" in gold and 4 goals numbered 01–04 in a 2-column list. **Hide "Growth and development" while it has no data.**

### `/about/rules`
Sections: **Borrowing at a glance** as one table (rows: Student teachers, Instructors and staff, Online users; columns: Items at a time, Books in Khmer, Books in English, with the renewal notes as muted sub-lines). This **replaces both** the three glance cards and `RulesAudienceTabs`. On mobile it becomes stacked definition blocks. Then **The rules in full** as a numbered list (gold numbers, navy rule names, clauses as dash lists) that stays server-rendered and printable. Then **In the library** as two lists, "Please do" (green check) and "Not permitted" (red no-symbol). Then **Penalties** as a table (Situation | Consequence) with "Serious breach" as red text under the row title, not a coloured box. Then **Online access** as one paragraph and a link. Then **Questions about a rule?**: the review date and policy version, and Call (primary), Contact and Print.

### `/about/timings`
A status line between hairlines ("● Closed now · Opens Thursday at 7:00 AM", with "Phnom Penh time (UTC+7)" on the right), driven by `LibraryOpenStatus` / `lib/about/status.ts`. Then **Opening hours** as a Day | Hours table with today's row marked "Today" in brand text, and a "Special hours" row for the exam period. Then **Holidays and closures**. Then **Plan your visit** as an address / phone / today definition list with Directions, Contact and Rules. Then **When the library is closed** as an e-Library paragraph and a link.

### `/about/collection`
**In numbers:** 4 figures with vertical hairlines and the "titles vs copies" note. **Physical and digital holdings:** two columns, each with a definition list and a bold total row. **Browse by subject:** one Dewey table (Class | Subject | Titles | Share with a thin 4px brand bar scaled to the largest class) and a footnote on the duplicated 800 code. This **replaces** `DdcExplorer` + `DdcTable` showing the same data twice. **Languages:** an inline list. **Special collections:** rows with a "Browse" link or "At the library desk".

### `/about/team`
**Our team:** 3 figures (12 members, service areas, days open). No group photo here: the page shows only the library team’s own portraits. **Leadership:** the Head and the Deputy Head side by side, each with a 150px portrait, a gold role label (EN · KM), the name in serif navy, the Khmer name and one qualification line. Then one section per roster group (Cataloguing and processing, Reader services, Research support) as a portrait grid (3 columns on desktop, 2 on mobile; portrait 4:5 with radius 10, then gold role, navy name, Khmer name, a one-line qualification summary and "View profile"). The full qualification stays on the profile page. Then **Need help from the team?**: the official channels and the "personal contact details are not published" note. Keep `teamRosterGroups` and the staff profile links. When a photo is missing, show navy initials on `bg-surface-brand-soft`. (The live photo for Mrs. Pheng Ampor is broken at its source URL; flag it, do not fake it.)

### `/about/committee`
**Layout: full width (this page only).** The Committee page does not use the sticky left column. It is built from full-width bands, like the About landing page, in this order:
- **About bar:** a slim, sticky white bar under the site header, with "About" and the 6 About pages as horizontal links (the active page has a 2px brand underline and `aria-current`). On the right are "On this page" anchors (Leadership, Chart, Contact). It replaces the left rail on desktop; on mobile, keep the page switcher and the section tabs.
- **Hero band (white):** the breadcrumb, then two columns. On the left: eyebrow, H1 "Library **Committee**", Khmer title, intro, actions and a line linking to the Library Team directory. On the right: "One committee, three groups" as 3 rows with hairlines, each with a big serif count, group name, Khmer name, one-line description and overlapping avatars.
- **Leadership band:** a 340px Chair portrait (4:5, radius 14) with role, name and Khmer name. Beside it: eyebrow "Leadership", H2 "A message from the **Chair**", the message as a 28px italic serif quote with a 2px gold left rule (only when `COMMITTEE_HEAD_MESSAGE` has text), then a hairline and the Vice Chair row with profile links.
- **Org chart band (navy):** as described below.
- **Contact band (white):** two columns, the heading "Questions about library **governance**?" on the left and the contact list, buttons and review note on the right.
- **Pager:** Previous page, Library Team.

Sections:
1. **One committee, three groups** (`#about`): the purpose paragraph, then 3 columns separated by vertical hairlines (stacked with hairlines on mobile). Each column has the group's published-seat count as a big serif navy figure, the group name in navy, the Khmer name, its one-line description from `committee_sections.description_*`, and a row of overlapping 30px avatars. This replaces the "12 members / 3 groups / 2 leadership roles" stat line and the old numbered group list.
2. **Leadership** (`#leadership`): two columns. On the left is the Chair's 4:5 portrait (220px), with the gold role label (EN · KM), the name in serif navy, the Khmer name and the staff position. On the right: a gold-rule eyebrow "Message from the Chair", then the message as a large italic serif pull quote. The message comes only from `COMMITTEE_HEAD_MESSAGE` through `resolveHeadMessage()`; when it is null, drop the quote and let the Vice Chair row move up. **Never write the message in code.** Below the quote, after a hairline, comes the Vice Chair row (72px round avatar, role, name, Khmer name, responsibility), then text links to both profiles. On mobile the Chair's photo is 112px beside the name, and the quote and Vice Chair stack below. Which seats count as leadership comes from `layout_variant = 'leadership'`, never from the role text.
3. **Organisation chart** (`#chart`): a **full-width navy band** that breaks out of the content column and spans the whole page width (`bg-plate`, inner `max-w-[1136px]`, padding 88px top / 80px bottom on desktop, 40px on mobile, edge to edge). Rebuild `CommitteeOrgChart` inside it:
   - **Band header:** a gold-rule eyebrow "Organisation chart", H2 40px / 28px "How the committee is **organised**" (white, with "organised" in light gold), the Khmer title, one line of intro that includes the published counts, and a white "Print or save as PDF" link on the right.
   - **Library building background:** like the Press band, the band's background is the photo of the PTEC Library building (`docs/about-redesign/photos/library-building.jpg`; copy it to `public/about/library-building.webp`) under a flat navy overlay of about 86–88%. Use `background-size: cover`, centred at about 40% vertically. Use `background-attachment: fixed` on desktop so it stays locked while the page scrolls, and `scroll` below `lg` and under `prefers-reduced-motion`. It is decorative only, and hidden in print.
   - **Leaders**, centred top-down: "01 Leadership", then the Chair node (136px round photo, 112px on mobile, 2px gold ring with a navy gap, gold role "Chair · ប្រធាន", serif white name, Khmer name), a 1px white/28% line, then the Vice Chair node (108px, 92px on mobile, softer ring), then a line down to a horizontal bus that drops into two columns.
   - **Group boxes:** each column is a group box (white/6% fill, white/12% border, radius 16px). Its header has the gold numeral 02 / 03, the white group name, and the Khmer name with the count, above a hairline. Its members sit **5 across in one row** on desktop (3 across on mobile): 80px round photo (72px on mobile) with a white/22% ring, white name, Khmer name. Every node links to the staff profile.
   - **Mobile:** no bus. The leaders stack centred and the group boxes stack full width.
   - Keep the nested `<ol>`/`<ul>` semantics, `orgChartTiers()`, the print action and the one-page A4 print. **Print uses a light version** (white paper, navy text, no navy fill).
4. **Questions about library governance?** (`#contact`): unchanged.
Remove `CommitteeGroupCards` (icon tiles in dashed gold rings) and the "View members → /about/team#members" buttons. Do **not** add a members photo grid: the people are already on the Library Team page, and the org chart links to each profile.

## Language support (EN + KM)

- Every page must render correctly at `/en/...` and `/km/...`. Add any new strings to **both** `messages/en.json` and `messages/km.json` under the existing `about.*` namespaces. Never hard-code English in JSX.
- In `/km`, the Khmer title is the H1 (Hanuman, leading ≥ 1.5) and the English title is the secondary line. The gold key-word treatment applies to the Khmer title too: colour the last word or phrase, using a message key for the split instead of string slicing.
- The header language switch already exists; do not add another one.

## Photos

Real photos are in `docs/about-redesign/photos/` (6th Annual Education Conference and Fair booth, team photo, Action Research Vol. 3, conference poster, and the two `policy-*.jpg` photos from the Teacher Policy 2026 launch on 13 November 2026). Copy the ones the design uses into `public/about/`. Convert them to `.webp` (and `.avif` if the existing hero pipeline does), at most 1600px wide, and serve them with `next/image` with real `alt` text in both languages and explicit `sizes`. Staff portraits keep coming from `photo_url` through `lib/team/photo.ts`.

## Must not change

- `generateMetadata`, `PageJsonLd` / breadcrumb schema, `localeAlternates`, the Open Graph builders and `revalidate`.
- Data sources: `lib/about/content.ts`, `getPublicTeamData`, `getPublicCommitteeData`, the roster helpers and `ABOUT_CONTENT_REVIEWED_AT`. Add fields if needed; do not move data into JSX.
- Existing tests in `lib/about/*`, `lib/team/*`, `lib/committee/*` and `components/about/PeopleRoster.test.tsx`. Update the snapshots or queries only where the markup intentionally changed, and say so.
- Print styles (`data-about-print="hide"` and so on): the Rules and Committee pages must still print cleanly.
- Accessibility: one H1 per page, sections with `aria-labelledby`, real `<table>` with `<th scope>`, `aria-current` on the active nav item, 44px targets on mobile, and text contrast of at least 4.5:1 (gold text only at ≥ 18px or bold).

## Process

1. Read every file listed above and the mockup boards. Before editing, write a short plan: which components you will refactor, which you will delete (pill sub-nav, related-pages cards, icon tiles, `RulesAudienceTabs`, the `DdcExplorer` duplication) and which new ones you need (`AboutRail`, `OnThisPage`, `SectionTabs`, `PersonCard`, `StatRow`).
2. Build the shared shell and primitives first, then the pages in this order: rules, timings, collection, our-journey, team, committee, and `/about` last.
3. Check each page at 375, 768, 1024 and 1440px, in `en` and `km`, light and dark.
4. Run, in order: `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npm run lint`, `npx vitest run`, then the Playwright specs `e2e/a11y.spec.ts`, `e2e/smoke.spec.ts` and any `e2e/*about*` spec. Fix every failure; do not skip or weaken tests.
5. Work on a new branch `feat/about-redesign`. Commit in small logical steps (shell, then primitives, then one commit per page). Do not push or open a PR until I review.

## Acceptance criteria

- No dark gradient hero, no icon tiles, no nested cards and no coloured notice boxes on any About page. Sections are separated by hairlines only.
- Every page title shows navy + gold text; the Khmer title is in Hanuman; item subtitles are navy; numbers and role labels are gold.
- The left rail is sticky on desktop on all 6 sub-pages and lists the About pages plus "On this page". Mobile has the page switcher and the sticky section tabs.
- Khmer text is never clipped and reads well in `/km`. There are no uppercase tracking labels.
- One filled primary button per view.
- The Lighthouse a11y score is at least 0.95 and there are no new axe violations.
- All existing information is still present (except the empty Growth section), and nothing shows twice on the same page.

When done, show me before and after screenshots (desktop + mobile, EN and KM) for each page and a short list of the files you changed.
