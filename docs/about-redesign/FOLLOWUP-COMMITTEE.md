# Follow-up prompt: Committee page v2 + About landing updates

Paste everything below the line into Claude Code in the `e-library-ptec` repo, on the `feat/about-redesign` branch.

---

The About redesign is built. These are design changes agreed since then. The updated mockups are `docs/about-redesign/mockups/Committee.dc.html`, `CommitteeMobile.dc.html`, `About.dc.html` and `AboutMobile.dc.html`, and the full spec is in `docs/about-redesign/MASTER-PROMPT.md`. Read them first, then compare them with what is on the branch now.

## 1. Library Committee: make it more modern (main change)

The current page is too plain. Rebuild it as follows.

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

## 2. About landing: check these and apply any that are missing

6. **PTEC Library Press band:** a full-width navy band with a **locked (parallax) background photo** of students in the library (`students.jpg`).
   - Background: `bg-plate` plus the photo under a navy gradient overlay (97% on the text side, about 78% on the photo side), `background-size: cover` and `background-attachment: fixed` on desktop, so the photo stays still while the page scrolls over it. Fall back to `background-attachment: scroll` and a flat 88–95% overlay below `lg` (iOS ignores `fixed`) and under `prefers-reduced-motion: reduce`. Light text must keep at least 4.5:1 contrast.
   - Left column: gold-rule eyebrow "PTEC Library Press", H2 44px / 30px "Publishing the college’s own **research**" (white, with "research" in light gold), the paragraph (max 480px), a hairline, then the two figures in light gold separated by a vertical hairline ("30+" instructor titles, "4" bulletin titles), then one white button "Browse Press titles →" (full width on mobile).
   - Right column: a photo mosaic with a fixed height (540px desktop, 320px mobile), 2 columns × 2 rows, gap 16px (10px mobile). The tall left tile spans both rows and is `policy-books.jpg` (library staff holding Action Research Vol. 4 and 5). The two right tiles are Action Research Series Vol. 3 and the Reading Day book table (`books.jpg`). Every tile is `object-cover` with a 12px radius and a 1px white/14% border, so all edges line up. Add a short caption under the mosaic.
   - **Scroll animation:** the text column and each tile fade up 36px as they enter the viewport. Use CSS scroll-driven animation (`animation-timeline: view()`, range `entry 5% cover 30%`) inside `@supports`, or a small IntersectionObserver client island as the fallback. Stagger the tiles by about 80ms. Turn it off entirely under `prefers-reduced-motion`. Content must be fully visible with JavaScript off.
7. **Latest from DERL:** 3 items (photo 4:3, gold category label, navy title), newest first: "The 6th Annual Education Conference and Fair" (7 December 2026), with the theme in English and Khmer as in the mockup; "Presenting the PTEC e-Library and the KruPlan AI lesson planner" (December 2026); and "PTEC Library at the launch of Cambodia’s Teacher Policy 2026" (13 November 2026, photo `policy-visitors.jpg`), with the line "At the National Institute of Education, with the Teacher Reform Journey Report." and the Khmer title «ប្រកាសដាក់ឱ្យអនុវត្តគោលនយោបាយស្ដីពីគ្រូបង្រៀនឆ្នាំ២០២៦ និងផ្សព្វផ្សាយរបាយការណ៍កំណែទម្រង់គ្រូបង្រៀន» នៅវិទ្យាស្ថានជាតិអប់រំ. This replaces the older Reading Day item. Add "Follow DERL on Facebook" as a text link. Keep these items in a typed array in `lib/about/content.ts` for now, so they can move to the CMS later.

## Rules (same as before)

- Use only the existing tokens and fonts. Khmer text uses Hanuman with line-height of at least 1.5. Add every new string to both `messages/en.json` and `messages/km.json`, and add new Khmer strings to `docs/seo/KM-REVIEW.md`.
- Do not change data loading, SEO or JSON-LD, or the committee's "three states" (failed read, empty, published).
- Check 375, 768, 1024 and 1440px, in EN and KM, light and dark, and print the committee chart once.
- Run `NODE_OPTIONS=--max-old-space-size=4096 npx tsc --noEmit`, `npm run lint`, `npx vitest run`, and the Playwright a11y and smoke specs. Fix every failure; do not skip tests.
- Commit in small steps on `feat/about-redesign`. Do not push or open a PR. When done, show me before and after screenshots of the committee page (desktop and mobile, EN and KM) and the Press band.
