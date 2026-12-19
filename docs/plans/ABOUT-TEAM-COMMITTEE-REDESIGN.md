# Plan: Redesign `/about/team` and `/about/committee`

> For Claude Code. Read `CLAUDE.md` and `docs/LIBRARY-COMMITTEE.md` first — every
> rule there still holds (committee = relationship over `team_members`, no
> fabricated figures, three states, no role-text keying, both-locale
> revalidation, JSON-LD through `<PageJsonLd>`).

## 0. Goal in one paragraph

1. **Team page takes over the committee's look.** `/about/team` stops using the
   tab/filter directory and renders the same grouped, navy-banded roster that
   `/about/committee` renders today (`CommitteeRoster` — leadership tier first,
   then one panel per group, portrait cards with name in both scripts, position,
   qualification, "View staff profile →").
2. **Committee page gets a new institutional design**, modelled on BTEC's
   *Faculty of Pedagogy Research* page
   (https://www.btec.edu.kh/programs/faculty-pedagoy-research):
   eyebrow + two-tone heading → **Head's message** (a signed letter) →
   **framed organisation chart** (the poster in
   `docs/plans/assets/committee-org-chart-poster.jpg`, rebuilt as live,
   data-driven HTML) → **group cards** ("Departments" equivalent) → contact card.

Keep PTEC's own brand (navy `--color-blue-900`, gold rule, existing Khmer/English
fonts). Copy BTEC's **structure**, not its teal colour or Poppins/Sora fonts.

## 1. Reference: what the BTEC page actually does

Checked 2026-12-05 at 1280px:

| Block       | BTEC                                                                                                                                                                                             | PTEC equivalent                                                                                                                       |
| ----------- | ------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------------ | ------------------------------------------------------------------------------------------------------------------------------------- |
| Page banner | Photo banner, uppercase title, breadcrumb                                                                                                                                                        | Existing `AboutPageShell` hero (keep)                                                                                               |
| Eyebrow     | Small icon + "OUR PROGRAMS" in accent colour                                                                                                                                                     | `tc("category")` — "Library governance"                                                                                            |
| H2          | "Faculty Of **Pedagogy Research**" — second half in accent colour                                                                                                                         | "Library **Committee**" / "គណៈកម្មការ**បណ្ណាល័យ**" — accent = gold-600 (light) / gold-300 (dark)       |
| Message     | H3 "Acting Dean's Message", 5 paragraphs, "Kind regards," bold name, title, institution                                                                                                          | "Message from the Head" — letter signed by the committee chair                                                                       |
| Chart       | One big framed JPG (2322×3081) of the faculty org chart: gold/navy double frame, college seal watermark, portraits in tiers, Khmer name → English name → Khmer role → English role → degree | **Live HTML** org chart from committee data, same visual grammar (see §4.3). Poster image offered as an optional download only |
| Departments | Grey band, H2 "Departments", white cards: round icon with dashed ring, bold title, one-line description, solid "View Details →" button                                                          | "Committee groups": one card per `committee_sections` row with its `description_*`, button → the group on `/about/team`        |
| Footer      | Site footer                                                                                                                                                                                      | Existing `OfficialContactCard` + site footer                                                                                        |

Why live HTML instead of the JPG: the poster is not searchable, not translatable,
not accessible to screen readers, goes stale when a person changes, and the
reference poster itself contains a typo ("Managerment"). The chart must be drawn
from `committee_members_public` so it changes when the admin changes it.

## 2. Work on a fresh branch

The working tree is on `fix/admin-search-view` with unrelated untracked files.

```bash
git stash list   # do not touch the user's pending work
git checkout main && git pull
git checkout -b feat/about-team-committee-redesign
```

## 3. Phase A — `/about/team` adopts the committee roster

### 3.1 Extract a shared roster component

- Rename/generalise `components/about/CommitteeRoster.tsx` into
  `components/about/PeopleRoster.tsx` (server component, no island).
  Input: a neutral shape, not the committee type:
  ```ts
  type RosterPerson = {
    id: string; slug: string | null;
    name_km: string; name_en: string;
    headline_km: string | null; headline_en: string | null; // committee role OR staff position
    detail: string | null;          // education / qualification line
    photo_url: string | null; photo_alt: string | null;
  };
  type RosterGroup = {
    key: string; heading_km: string; heading_en: string;
    description_km: string | null; description_en: string | null;
    layout: "leadership" | "grid"; people: RosterPerson[];
  };
  ```
- Add two adapters: `lib/committee/roster.ts` (`CommitteeGroup[] → RosterGroup[]`)
  and `lib/team/roster.ts` (`PublicTeamMember[] + PublicTeamSection[] → RosterGroup[]`).
  Unit-test both (ordering, empty groups dropped, no profile link without slug).
- Keep `CommitteeRoster.tsx` as a thin wrapper (or delete it once both pages use
  `PeopleRoster`) — keep `.roster-*` CSS in `app/globals.css`.

### 3.2 Team page leadership tier

The team schema has no `layout_variant`. Choose **one** (default = option a):

- **(a) No migration:** the first team section by `display_order` renders as the
  `leadership` tier; all others are `grid`. Document this in the page comment.
- (b) Migration `0186_team_sections_layout_variant.sql`: add
  `layout_variant text not null default 'grid' check (layout_variant in ('leadership','grid'))`
  to `team_sections`, expose it in the admin section form, and set it on the
  "Head / Leadership" section. Follow CLAUDE.md's migration rules (RLS, revokes,
  view column list, `lib/team/anon-boundary.test.ts`).

### 3.3 Page changes — `app/[locale]/(public)/about/team/page.tsx`

- Replace `<TeamDirectory …/>` with
  `<AboutSection id="members" …><PeopleRoster groups={…} locale={locale}/></AboutSection>`.
- Keep: hero (title "Meet the people behind PTEC Library"), the mission lead +
  derived meta strip (≥ 4 members), JSON-LD `employee` + `ItemList`, empty state,
  contact card, `ContentLastUpdated`.
- Remove from this page: the service-area tab bar, featured block and quick-look
  drawer. **Keep the search field** (≥ 8 members) only if it can be done without
  turning the roster into a client island; otherwise drop it — 12 people fit on
  one screen per group.
- Each card shows: portrait 4:5 · bold name in the page locale · other script
  beneath · position in blue · education line (`education`) · "View staff profile →".
- Group headings come from `team_sections.name_*`. Ask the admin to set the team
  sections to mirror the official poster: **Leadership**, **Lecturers & Research
  Advisors**, **Library Officers & Librarians** (data change in `/admin/team`,
  not code). Note this in the PR description.
- Do not delete `TeamDirectory.tsx`, `TeamCard.tsx`, `TeamFeatured.tsx`,
  `TeamProfileSheet.tsx` in this PR if anything else imports them
  (`grep -r "TeamDirectory\|TeamCard\|TeamFeatured\|TeamProfileSheet" app components`).
  Delete only if unused, together with `TeamDirectory.test.tsx`.

### 3.4 Tests for phase A

- Update/replace `components/about/TeamDirectory.test.tsx` with a
  `PeopleRoster` test: group order, leadership first, card link accessible name
  contains the visible label, no "N/A"/placeholder portrait.
- Keep `lib/team/*.test.ts` green (anon boundary, public select).

## 4. Phase B — new `/about/committee`

### 4.1 Page order

```
AboutPageShell hero (unchanged: badge = department, action = Contact)
└─ §1 Intro + Head's message          id="message"
└─ §2 Organisation chart              id="chart"
└─ §3 Committee groups (cards)        id="groups"
└─ footer: OfficialContactCard (unchanged)
└─ ContentLastUpdated
```

Keep the three states: read failure → `NoticePanel` (caution); zero published
seats → `EmptyContentState`; otherwise the sections. §1 may render on its own
when there are no seats.

### 4.2 §1 Intro + Head's message — `components/about/CommitteeMessage.tsx`

- Eyebrow: Lucide `Landmark` + `tc("category")`, small caps, gold.
- H2 two-tone: `tc("headline.lead")` + `<span class="text-gold-600 dark:text-gold-300">{tc("headline.accent")}</span>`
  (en: "Library" / "Committee"; km: "គណៈកម្មការ" / "បណ្ណាល័យ").
- H3 `tc("message.heading")` — "Message from the Head" / "សារពីប្រធាន".
- Body paragraphs + sign-off ("Kind regards," · **name** · role · department ·
  college), two-column on ≥ lg with the signer's portrait (4:5, gold rule) on
  the right; single column on mobile, portrait above.
- **Content source — do not invent it.** The letter is attributed to a real
  person, so its text must come from the library. Add
  `COMMITTEE_HEAD_MESSAGE` to `lib/about/content.ts`:
  ```ts
  export const COMMITTEE_HEAD_MESSAGE: {
    en: string[] | null; km: string[] | null;   // paragraphs
    signerTeamMemberSlug: string | null;         // resolves name/role/photo from data
  } = { en: null, km: null, signerTeamMemberSlug: null };
  ```

  Render the message block **only when the current locale's text is non-null**
  (fall back to the other locale with `lang` set, as `LanguageAwareText` does).
  Signer name/role/photo are read from the committee data by slug — never typed
  into the page. Leave a `TODO(library):` and list it in the PR description.
- Later (optional phase D): make the message admin-editable via
  `system_settings` or a `committee_page` row.

### 4.3 §2 Organisation chart — `components/about/CommitteeOrgChart.tsx`

Server component, pure HTML/CSS, drawn from `groups` (the same data the roster
used). Visual grammar taken from the poster:

- **Frame:** a `figure` with a double border — outer gold (`--color-gold-500`,
  ~6px), inner navy hairline, 12px gap; cream/white paper background; the PTEC
  seal (`public/logo.webp`) as a centred watermark at ~6% opacity
  (`aria-hidden`, `pointer-events-none`).
- **Header inside the frame:** seal (64px) + college name km/en, then the chart
  title km/en ("ព័ត៌មានស្តីពីគណៈគ្រប់គ្រង គ្រូឧទ្ទេស និងមន្ត្រី ដេប៉ាតឺម៉ង់ស្រាវជ្រាវអប់រំ និងបណ្ណាល័យ" /
  "Profile of the Management Team, Lecturers and Officers — Department of
  Educational Research and Library"). Put the title strings in messages, not code.
- **Tiers:**
  - every member of a `leadership` group gets **their own centred row**, in
    `display_order` (poster: Head, then Deputy Head), joined by a 2px vertical
    connector;
  - each `grid` group is **one row** (wraps: 5 across ≥ lg, 3 ≥ md, 2 on phone),
    with a horizontal bus line + short drops to each node on ≥ md;
  - order of tiers = group order. **Never** key on role text ("Head", "Chair").
- **Node:** portrait 4:5 in a 2px red-brown/gold border (poster uses a thin red
  frame — use `--color-red-700` or gold, pick what passes contrast in both
  themes); then Khmer name (bold, navy), English name (small caps), committee
  role km/en (blue), qualification (`education`, muted). Whole node is a link to
  the staff profile when `slug` exists (accessible name "View staff profile: <name></name>").
  No photo → initials tile (reuse `committeeInitials`), never a stock face.
- **Semantics:** `<figure>` + `<figcaption>`; inside, an `<ol>` of tiers each
  holding an `<ul>` of people, so a screen reader hears the hierarchy as nested
  lists. Connectors are CSS pseudo-elements only.
- **Mobile (< md):** drop the horizontal buses; tiers stack, people in a 2-column
  grid per tier, one vertical line on the left edge to keep the "tree" reading.
- **Dark mode:** frame and paper switch to `--surface-*` tokens; literal navy
  only where text sits on it (same rule as `.roster-band`).
- **Print:** `@media print` — frame fits A4 portrait, watermark kept, links
  hidden. Add a `PrintPageAction` button "Print / save chart as PDF" above the
  figure.
- **Optional:** "Download official poster (JPG)" link to
  `/about/committee-org-chart.jpg` only if the library supplies a corrected
  poster (the reference copy has a typo). Do not ship the reference copy.

### 4.4 §3 Committee groups — `components/about/CommitteeGroupCards.tsx`

BTEC "Departments" pattern on a muted band (`bg-surface-muted`, full-bleed):

- H2 centred `tc("groups.heading")` — "Committee groups" / "ក្រុមក្នុងគណៈកម្មការ".
- One white card per group (2 across ≥ md, 3 ≥ lg), shadow-sm, rounded-xl:
  round 64px icon tile (navy fill, dashed gold ring offset 6px) with a Lucide
  glyph chosen by `layout` + position in order (`Landmark` for leadership,
  `GraduationCap`, `BookOpen`, fallback `Users` — not by heading text);
  bold title = group heading; one/two lines = `description_*` (omit if null);
  member count chip; solid navy button "View members →" linking to
  `/about/team#group-<section-key>` (add matching `id`s in `PeopleRoster`).
- Cards are equal height; the button sits at the bottom.

### 4.5 Messages (`messages/en.json` + `messages/km.json`, `about.committee`)

Add: `headline.lead`, `headline.accent`, `message.heading`, `message.signoff`,
`chart.heading`, `chart.title`, `chart.caption`, `chart.print`,
`groups.heading`, `groups.viewMembers`, `groups.count`. Keep existing keys used
by the contact card / states. Khmer strings: write them properly (the user is a
native speaker and will review); do not machine-transliterate names.

### 4.6 JSON-LD

Unchanged shape (`AboutPage` with `member`, `ItemList` of members with slugs).
If the message renders, do **not** add it as a `Quotation`/`review` — just page text.

### 4.7 Remove

The old `#purpose` InformationCard and `#members` roster section from the
committee page (the purpose sentence can become the first line under the H2).
`CommitteeRoster` is no longer used here.

## 5. Navigation, cache, docs

- `lib/about/nav.ts` order stays (team → committee); update
  `nav.committee` description if wording changes; `lib/about/nav.test.ts` green.
- Revalidation: committee actions already revalidate `/about/committee`; make
  sure **team mutations and committee mutations both revalidate `/about/team`
  and `/about/committee`** (the team page now shows the same grouping idea, the
  chart shows team data). Use `revalidateLocalizedPath`.
- Update `docs/LIBRARY-COMMITTEE.md` "Public page" + "The roster system is
  shared" sections to describe the new layout; keep the architecture section.

## 6. Verification (do all before opening the PR)

```bash
npx tsc --noEmit
npm run lint
npx vitest run lib/committee lib/team lib/about components/about
npm run test:e2e -- e2e/committee.spec.ts e2e/about-nav.spec.ts
npm run build
```

- Update `e2e/committee.spec.ts`: chart renders one node per published seat,
  draft seats absent, node links reach `/about/team/<slug>`, both locales,
  canonical + hreflang, ItemList count, **no horizontal overflow at 390px**.
- Add `e2e/team.spec.ts` (if missing): groups in order, leadership first, card
  links work, `#group-*` anchors exist for the committee cards.
- Use the `run-e-library-ptec` skill to start the app and screenshot both pages
  at 1440, 1024, 768, 390 px, light + dark, `/` and `/km`. Compare the committee
  chart against `docs/plans/assets/committee-org-chart-poster.jpg`.
- Accessibility: one H1, H2/H3 order, chart readable as nested lists, focus
  visible on every node link, contrast ≥ 4.5:1 for text on gold/navy.
- Run `npm run doctor`.

## 7. Open questions for the library (put in the PR description)

1. Head's message text in English and Khmer, and confirmation that the Head
   (Mrs. Tholthoeun Chanraksmey) approves publishing it.
2. Should team sections be renamed to the poster's three groups?
3. Is a corrected official poster available to offer as a download?
4. Name spellings to reconcile (seen live 2026-12-05): "Chanraksmey" vs
   "Chanraeksmey"; "Nhor Sanhui" vs alt text "Sanhei"; "Sek Somsokneang" vs alt
   "Samsokneang".

## 8. Suggested commit sequence

1. `refactor(about): extract PeopleRoster from CommitteeRoster`
2. `feat(team): /about/team renders the grouped roster`
3. `feat(committee): head's message block (hidden until content supplied)`
4. `feat(committee): live organisation chart`
5. `feat(committee): committee group cards`
6. `test(about): team + committee e2e; docs`
