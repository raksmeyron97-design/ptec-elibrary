# Master prompt: Redesign the thesis detail page (`/theses/[slug]`)

Paste everything below the line into Claude Code, opened at the root of the `e-library-ptec` repo.

---

You are a senior frontend engineer working on the PTEC e-Library (Next.js 16 App Router, Tailwind v4 tokens in `app/globals.css`, next-intl EN/KM). Read `CLAUDE.md` and `AGENTS.md` first and follow them.

## Goal

Redesign the thesis detail page so it looks calm, modern and professional. Today it stacks too many shapes: a parchment title card, a blue access card holding a coloured status box, a separate facts card, a reading card with an extra toolbar, a cite card, a record-status card with grey stat tiles, and a rank pill. The sign-in prompt appears three times. Replace all of that with **one background, thin divider lines, strong typography, one primary action, and one Details table**, the same system already used on the redesigned book detail page and the About pages.

Change **layout, styling and content structure** only. Keep every data read, the access logic, SEO, JSON-LD, Google Scholar meta, caching (`revalidate`, `generateStaticParams`), i18n and accessibility behaviour working exactly as now.

- **Approved design (desktop, mobile, and every access state):** https://claude.ai/artifact/DssJXUARUrAtKviB2CC9kB
- **Local copy of the mockup markup:** `docs/thesis-redesign/mockups/` (`Main.dc.html` desktop, `Mobile.dc.html`, `States.dc.html`). These are design references only. They use inline styles and `/_blob/` URLs: read them for structure, spacing and copy, never copy them into the app.
- **Visual consistency:** match the merged book detail page (`app/[locale]/(public)/books/[slug]/page.tsx`): hairline sections, the sticky left column with "On this page", button styles. Match the About pages for heading colour and type.

### Files in scope

- `app/[locale]/(public)/theses/[slug]/page.tsx` (composition only; do not touch the data and SEO code)
- `components/ui/theses/record/*`: `ThesisRecordView`, `ThesisTitleBlock`, `AccessPanel`, `FactsGrid`, `SectionNav`, `ReadingSection`, `AbstractBlock`, `ContentsList`, `FullTextPreview`, `ReferenceList`, `CitePanel`, `RecordStatus`, `RelatedTheses`, `ActionDock`, `styles.ts`
- `lib/theses/record.ts` only where the page needs a fact moved (see Details), never to change access decisions
- `messages/en.json` and `messages/km.json` for new or renamed labels (add both languages, every time)

## Design system

**Width.** Use the shared container: `page-container` (`--page-max: 1280px`, `--page-gutter: clamp(20px, 4vw, 40px)`). Remove `max-w-[1240px] px-4 sm:px-6 lg:px-8`.

**Colour.** Existing tokens only, no hex values, dark mode must keep working.
- One page background (`bg-bg-app` / `bg-bg-body`, whichever the book page uses). No section sits on its own card.
- Dividers `border-divider` between sections; a lighter divider between table and list rows.
- **PTEC navy** (`text-brand`): the H1, section headings (H2), report titles in Contents, related-thesis titles, links, the one primary button.
- **PTEC gold** (`text-accent-text`, i.e. `--ptec-accent-text`): the Contents item numbers (24px, so they pass contrast) and the rank icon stroke. Never gold body text.
- No tinted status boxes (`info/success/warning` tones), no `bg-parchment`, no `bg-surface-brand-soft`, no `bg-plate` pill, no grey stat tiles.

**Type.** Fonts already loaded in `app/fonts.ts`.
- English H1 and H2: Crimson Pro via `font-record` (it falls back to Hanuman for Khmer). H1 40px desktop / 28px mobile, weight 700, leading 1.15, `text-balance`. H2 26px / 24px, weight 600.
- Khmer title (`title.lang === "km"` or the parallel `titleKm`): Hanuman (`font-kh`), leading ≥ 1.6 for headings and ≥ 1.75 for body, no negative tracking.
- Body Inter 16px, leading 1.75, measure 68ch. Meta and labels 13–14px `text-text-muted`.
- **Remove the uppercase tracked `LABEL` style** from headings and labels. "At a glance", "Record status", "Cite this thesis", "Read this thesis" become sentence-case headings or disappear (see below). Uppercase does nothing for Khmer and looks noisy in English.

**Shape.**
- Radius 8px on buttons only; 6px plus the soft shadow on the cover (as on the book page). No `rounded-2xl`/`rounded-xl` containers, no `shadow-sm` cards, no gradients.
- Buttons: one filled primary per view (`bg-brand`), outlined secondaries (`border-border-strong bg-bg-surface`), quiet text buttons with a 16px icon. 44px high on desktop, 48px on mobile.
- Tabs (abstract language, citation formats, mobile section bar): plain text with a 2px brand underline on the active item and a 1px divider under the row. No filled tab pills.

## Layout: desktop (`lg` and up)

Breadcrumb `Home / Theses / {type}` (small, muted, 32px below it). Then a grid: `lg:grid-cols-[260px_minmax(0,1fr)] gap-16`, right column capped at `max-w-[800px]`.

**Left column, `lg:sticky lg:top-6 self-start`:**
1. Cover image (3:4, 6px radius, soft shadow) when `cover_url` exists. When it does not, show a plain 3:4 block in `bg-surface-muted` with the PTEC seal and the short type label, nothing louder. (Ask me if you think dropping the block entirely is better; the mockup keeps it for consistency with books.)
2. **The reading action** (`AccessPanel`, restyled): one button and one muted sentence under it. No heading, no status box. See "Access states".
3. Quiet row: Save (bookmark), Share, Cite (jumps to `#cite`), spread across the column width.
4. Hairline, then "On this page": Overview, Abstract, Contents (with the count right-aligned), Details, Cite this thesis, Related theses. Active item gets a 2px brand inset left border, others a 1px divider. Move the active-section logic from `SectionNav.tsx` (`useActiveSection`) into this list; list only sections the record has (`record.sections`, plus the always-present Details and Cite).

**Right column, in order, each section separated by `mt-10 pt-8 border-t border-divider`:**
1. **Overview** (no top border): eyebrow `{typeLabel} · {degree}` (13px, navy, weight 600) → H1 → Khmer parallel title (Hanuman 20px, `text-text-body`) → byline → institution line → one meta row.
   - Byline: "by" + the **first 3 authors** as links, then a text button "and N more" that expands the full list inline (client island, `aria-expanded`). Advisors stay on their own line ("Advisor …") when present.
   - Institution line, muted: `{institution} · {faculty} · {cohort}`.
   - Meta row (14px, muted, gap 20px): rank as text with a 16px gold award icon, "Top 10 · #3 most downloaded" (only when `record.rank != null`); academic year; language; "10 reports" when contents exist. No pill.
   - Drop the `lead` paragraph from the title block: it repeats the abstract's first sentence a few lines below.
   - Drop the seal-and-institution footer row; the institution line replaces it.
2. **Abstract**: H2 "Abstract" with the EN / ខ្មែរ toggle right-aligned on the same baseline (text tabs). Body text only. **Remove the reading toolbar** (word count, read time, A− / A+ size control) from the page. Keywords: one paragraph, bold "Keywords" label, then the first 8 as comma-separated links, then a "+N more" text button that reveals the rest. No chips.
3. **Contents**: H2 with "10 reports · page numbers as printed" muted on the right. Each entry is a 3-column row `40px | 1fr | 56px`: gold number (Crimson Pro 24px), navy title 15.5px/600 with authors muted under it, page number right-aligned. Hairline between rows. **Fix:** the page number currently prints in Khmer digits on the English page ("p. ៣"). Format numbers with the page locale (Khmer digits only on `/km`).
4. **Details**: one `<dl>` table, `grid-cols-[180px_minmax(0,1fr)]`, label muted, hairline under each row. This merges today's FactsGrid, the licence, RecordStatus and the permanent link. Rows, only when the record has the value: Type, Degree, Faculty (link to the program/faculty listing), Cohort · academic year, Institution, Published, Language, Full text ("PDF · free for signed-in readers" or the matching state sentence), Licence (link when it has a URL), Usage ("10 views · 2 downloads", locale number format), Record status ("Verified by the library on {date}" or "Not yet verified by the library. Check the authors, year and publisher before citing." followed by the "Report incorrect details" link), Permanent link (monospace, `select-all`, wraps). Facts already printed in the Overview (title, authors) are not repeated, but type, degree and faculty do repeat here because this is the reference table.
5. **Full text** section: remove it. The reading action in the left column (and the mobile button + dock) already covers it. Keep `FullTextPreview` only if it renders a real preview for readers who can open the file; if so, place it after Contents with an H2 "Preview" and no extra sign-in prompt.
6. **References** (when present): same list treatment as Contents, no card.
7. **Cite this thesis** (`id="cite"`): H2, format tabs (APA, MLA, Chicago, IEEE, BibTeX, RIS) as underline tabs with the existing keyboard handling, then the citation as plain text (Crimson Pro 18px for prose styles; BibTeX/RIS in monospace 13px with the existing hint line). Then "Copy citation" (outlined) and "Download .txt" (text button). The permalink moved to Details, so remove it here. No grey box around the text.
8. **Related theses**: H2 with "Browse all theses →" on the right. A plain list: title (navy link, Hanuman when Khmer), then muted "first author and N more · year · faculty". Remove the "Same faculty" tags and any card.
9. `ResourceConnections` (subject and author hubs) after it, restyled to plain links in the same section style if it uses cards.

## Layout: mobile (below `lg`)

Single column in this order: back link "← Theses" (44px target), eyebrow, H1, Khmer title, byline (first 2 + "and N more"), institution line, rank line, then the **reading action** full width (48px), its sentence centred, and Save / Share / Cite as a 3-column quiet row.

Then a **sticky section bar** (`sticky top-[var(--ptec-sticky-top)]`), page background, divider top and bottom, horizontally scrollable text tabs: Abstract, Contents 10, Details, Cite, Related. This is the existing `SectionNav` behaviour, restyled; it is the only place it is mounted on phones.

Sections as on desktop with these changes:
- Abstract clamps to about 6 lines with a "Read full abstract" text button.
- Contents shows the first 4 entries and an outlined full-width "Show all 10 reports" button; the page number joins the authors line ("… · p. 3").
- Details stacks label above value (13px muted label, 15px value).
- "Copy citation" is full width.

**ActionDock**: keep the logic (appears once the reading action scrolls away, steps aside at the footer, same `useThesisAccess` state). Restyle it to a white bar with a top divider: the primary button (`flex-1`, 48px, 8px radius) plus one 48px outlined Save icon button. Remove the glass styling and 16px radii. Keep the assistant entry point if product still needs it, as a second outlined icon button.

## Access states

Same states and the same server/client logic as today (`lib/theses/access.ts`, `useThesisAccess`). Only the presentation changes: one button (or two), one muted sentence, no status box, no tone colours. The sentence stays a `role="status"` live region.

| State | Buttons | Sentence (existing message keys) |
|---|---|---|
| `open` | Primary "Read online"; outlined "Download PDF" | `accessOpenBody` |
| `sign_in` | Primary "Sign in to read" (lock icon) | `accessSignInHint` |
| `profile_incomplete` | Primary "Read online"; outlined "Complete profile" | `accessProfileBody` |
| `protected` | Outlined "Contact the library" | `accessProtectedTopTen` / `accessProtectedAdmin` |
| `no_file` / `unavailable` | Outlined "Request a copy" | `noPdfPanelBody` |
| pending | 44px skeleton bar | `accessCheckingBody` |

The `*Title` strings (e.g. `accessSignInTitle`) are no longer shown; keep them as the button's `aria-describedby` text or remove them if unused (then remove from both message files). The download error stays a `role="alert"` line under the buttons.

## Must not change

- `generateMetadata`, `thesisScholarMeta`, `thesisJsonLd`, `breadcrumbSchema`, `PageJsonLd`, `ThesisViewPing`, `ThesisEditLink` (keep the staff Edit link beside the breadcrumb).
- Exactly one `<h1>`, inside one `<article>`. Section ids used by anchors and tests (`abstract`, `contents`, `references`, `cite`, `thesis-access`) stay the same, plus a new `details`.
- No access decision moves to the client; no file URL enters the page payload.

## Checks before you finish

1. `npm run lint`, `npm run typecheck` (or `tsc --noEmit`), and the unit tests in `components/ui/theses/record/*.test.tsx`; update tests whose markup expectations changed, never delete their access assertions.
2. Run the e2e specs that touch theses (`e2e/` grep "theses") and update selectors only where the structure deliberately changed.
3. Look at the page at 375, 768, 1024, 1280 and 1440px, in `/theses/...` and `/km/theses/...`, light and dark, signed out and signed in, using the live example `quality-of-teaching-and-learning-21st-century-action-research-top-10-cohort-3-2024-2025` (20 authors, 10 contents entries, rank #3) and one thesis with no cover, no contents and an advisor.
4. Confirm: no element on the page has a rounded border container other than buttons and the cover; the sign-in prompt appears once on desktop (plus the dock on phones); Khmer text never clips its vowels and never renders uppercase.
5. Commit on a new branch `redesign/thesis-detail` with a clear message. Do not push or open a PR unless I ask.
