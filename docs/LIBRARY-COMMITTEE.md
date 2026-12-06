# Library Committee

The public committee page (`/about/committee`, `/km/about/committee`) and its
admin surface (`/admin/team/committee`).

**The one architectural decision: the committee is a RELATIONSHIP, not a second
directory of people.** `team_members` stays the canonical person record —
name in both languages, portrait, education, bios, slug, linked account,
publish state, privacy toggles. The committee stores only what is true about
the *committee*: which person holds a seat, under what role, in which grouping,
in what order, and whether the seat is published.

```
                     team_members
                  (canonical people)
                           │
              ┌────────────┴────────────┐
              │                         │
        /about/team              committee_members  ──►  committee_sections
                                          │
                                          ▼
                                 /about/committee
```

## Schema (migration `0150_library_committee.sql`)

| Table | Holds | Notes |
|---|---|---|
| `committee_sections` | `name_km/en`, `description_km/en`, `display_order`, `layout_variant`, `is_active` | `layout_variant` is CHECKed to `leadership \| grid` |
| `committee_members` | `team_member_id`, `committee_section_id`, `role_km/en`, `responsibility_km/en`, `display_order`, `is_published` | one row = one seat |

Four decisions worth keeping:

- **`unique (team_member_id)`, not `unique (team_member_id, committee_section_id)`.**
  The committee is one body: a person holds one seat, with one role. The pair
  would also not do the job — `committee_section_id` is nullable and NULLs never
  collide in a UNIQUE index, so two *unsectioned* seats for one person would both
  be accepted and the reader would meet them twice.
- **The cascade points at the person.** `team_member_id … ON DELETE CASCADE`:
  deleting a person retires their seat. Nothing travels the other way — removing
  a seat is a DELETE on `committee_members` and reaches no parent. That is the
  structural half of the promise the admin dialog makes in words.
- **`committee_section_id … ON DELETE SET NULL`.** Deleting a grouping must
  leave the seats standing (unsectioned, still published), never delete people.
- **`is_published` defaults to FALSE**, where `team_members.is_published`
  defaults to true. A committee listing is an institutional statement about
  governance; a seat reaches the public page only when someone publishes it.

Both tables have RLS enabled *and* an explicit `REVOKE … FROM public, anon,
authenticated` (CLAUDE.md's rule for a new public-schema table — PostgREST
auto-exposes every table on this project).

### The public read model

`committee_members_public` is the only relation the public page reads, through
the service client — the same path `/about/team` takes (`lib/team/data.ts`).

It carries **no phone, no email, no account link and no full biography**, so
the committee page cannot leak a contact detail even by a careless select. A
reader who wants more is sent to the staff profile page, which already enforces
the per-member privacy toggles.

`slug` is exposed as `case when tm.is_published then tm.slug end`: the profile
link is the one place the two surfaces meet, and a slug for a member who is not
published on `/about/team` is a URL the middleware slug gate answers with a 404.
The view withholds it rather than leaving the page to remember.

## Public page

`app/[locale]/(public)/about/committee/page.tsx` renders inside
`AboutPageShell`, like the other About pages. `committee` was added to
`ABOUT_PAGE_KEYS` / `ABOUT_NAV` at the same time: the page was already in the
header's About menu and in `sitemap.xml` but was not part of the About model, so
it alone had no sub-navigation, no breadcrumb, no pager and no related-pages
block.

- **Three sections, in this order**, modelled on the structure (not the
  colours or fonts) of BTEC's faculty pages, in PTEC's own navy and gold:
  1. **Intro + Head's message** (`#message`, `components/about/CommitteeMessage.tsx`):
     a gold eyebrow, a two-tone H2 ("Library **Committee**"; the accent is
     gold-700 in light mode — the lighter gold-600 is 2.8:1 on white, under
     even the large-text floor — and gold-300 in dark), the committee's
     purpose in one sentence, then the Head's message as a signed letter with
     the signer's portrait. **The letter is never written by the code.** Its
     paragraphs live in `COMMITTEE_HEAD_MESSAGE` (`lib/about/content.ts`,
     null until the library supplies them), and `resolveHeadMessage()`
     (`lib/committee/presentation.ts`) renders it only when there is text in
     either language AND `signerTeamMemberSlug` resolves to a PUBLISHED seat
     on this committee — name, role and portrait are read from that seat, so a
     signer who leaves the committee takes the signature with them.
  2. **Organisation chart** (`#chart`, `components/about/CommitteeOrgChart.tsx`;
     `.org-*` in `app/globals.css`): the college's printed poster rebuilt as
     live HTML from the published seats — a gold double frame on paper, the
     seal as a 6% watermark, the college name and the chart title in BOTH
     scripts on either locale (it replicates an official bilingual document),
     then the people in tiers. `orgChartTiers()` gives each member of a
     `leadership` section a row of their own and every `grid` section one row;
     a node is the portrait (a thin red frame, gold in dark mode) over Khmer
     name, English name, role in both languages and qualification, and the
     whole node is an overlay link to the staff profile ("View staff profile:
     <name>"). It is a `<figure>` holding an `<ol>` of tiers, each a `<ul>` of
     people with the group's name as hidden text, so a screen reader hears the
     hierarchy as nested lists; every connector is a pseudo-element. From 48rem
     a tier of 2–5 people hangs from a horizontal bus (a larger group wraps
     without one — a bus across a wrapped row points at nobody); on a phone the
     tiers stack, two across, off one vertical line down the left edge. The
     reference poster image is NOT shipped: it carries a typo and goes stale.
     **Print** — "Print / save chart as PDF" (`PrintPageAction isolate`) prints
     the chart alone on one A4 portrait sheet (`@page org-chart`); verified with
     the poster's own shape, two leadership rows and two rows of five.
  3. **Committee groups** (`#groups`, `components/about/CommitteeGroupCards.tsx`):
     one card per group on a full-width muted band — a navy icon tile in a
     dashed gold ring (glyph by layout and position via `groupCardIcons()`,
     never by name), the group's name and description, its member count, and
     "View members". The button goes to `/about/team#members`, the team
     roster, not to one of its panels: committee groups and team sections are
     separate tables with nothing joining them.

  Nothing in the page knows the words "Head" or "Deputy Head": which group
  leads, what it is called in either language and who is in it are editorial
  data, and every treatment keys on `layout_variant`, never on the text of a
  role.
- **Three states, not two.** A failed read renders a "temporarily unavailable"
  notice; an empty committee renders the "being prepared" state with the official
  contact route. Saying "no members are published" when the database did not
  answer is a false statement about the institution.
- **No fabricated figures.** The only numbers on the page are counts of
  published seats: the total beside the chart's heading, and each group's on
  its card.
- **Structured data**: `AboutPage` with the members as `member` of the library
  Organization (not `employee` — sitting on the committee is a role, and some
  holders of it are college staff rather than library staff), plus an `ItemList`
  of only those members who *have* a profile page.

## The roster system is shared with `/about/team`

Both pages draw `components/about/PeopleRoster.tsx` — a server component with
no client island — from a NEUTRAL shape (`RosterGroup` / `RosterPerson` in
`lib/about/roster.ts`), never from either page's own rows. Each page has an
adapter that says what its rows mean on a card:

| Adapter | Headline | Detail line | Leadership note | Which group leads |
|---|---|---|---|---|
| `lib/committee/roster.ts` | committee role; the staff position only when no role exists in either language (and the card is told which) | `education` | the seat's responsibility | the section's `layout_variant` |
| `lib/team/roster.ts` | staff position | `education` | — | the **first** team section with anyone in it, by `display_order` |

`team_sections` has no layout column, and one flag did not earn a migration:
which section leads is whichever one the admin puts first in
`/admin/team/sections`. Nothing reads the text of a section name or a
position.

Every panel carries `id="group-<key>"` (`rosterGroupAnchor()`; the key is the
section id, or `unsectioned`), so another page can link straight to a group.

The team page used to draw a tab bar of service areas, a search field, a
featured block and a quick-look drawer — all one client island. They went
with the move to the grouped roster: grouped by section, the whole team fits on
a few screens, and the full profile is one click away on `/about/team/<slug>`.

## Admin

`/admin/team` and `/admin/team/committee` are two tabs of one workspace.

- **Adding a member searches the people who already exist.** When the person is
  missing, the dialog links to `/admin/team/new` — the existing team form, with
  its photo upload, bilingual identity, education, account linking and publish
  logic. There is deliberately no second person form.
- **Removing a seat is not deleting a person.** The confirm dialog says so, the
  action writes `team_member_deleted: false` on its audit row, and
  `lib/committee/schema.test.ts` fails if a `team_members` write ever appears in
  the committee actions.
- Reordering is server-resolved (up/down, neighbours read from the stored
  order), so a stale page cannot swap two rows that are no longer adjacent.
- Sections live at `/admin/team/committee/sections`.

### Authorization

One resource, `users`, through the existing registry (`lib/admin/access-policy.ts`):

| Policy | Kind | Requires |
|---|---|---|
| `team.committee` | route `/admin/team/committee` | `users: read` |
| `team.committee.sections` | route `/admin/team/committee/sections` | `users: write` |
| `team.committee.manage` | action | `users: write` |
| `team.committee.sections` | action | `users: write` |

An account trusted to decide who appears on `/about/team` is the account that
decides who appears on `/about/committee`; a separate resource row would have
been a permission nobody would ever configure differently. Read opens the
roster and its counts; every mutation is re-checked by `requireAction()`.

### Cache

Committee mutations revalidate `/admin/team`, `/admin/team/committee`,
`/admin/team/committee/sections` and `/about/committee` (through
`revalidateLocalizedPath`, so both locales are hit — a bare
`revalidatePath("/about/committee")` is a silent no-op). **Team mutations
revalidate `/about/committee` too**: the committee renders the same people, so
a corrected name that invalidated only `/about/team` would leave the two pages
disagreeing.

## Tests

| File | Rule |
|---|---|
| `lib/committee/public.test.ts` | deterministic public order at the editor's default `display_order`, no heading without a member, the profile link only where one resolves, a committee role and a library position never reported as the same kind of fact |
| `lib/committee/schema.test.ts` | source scan: no person field on `committee_members`, the cascade direction, the single-column unique index, RLS + revokes, no contact column in the public view, no `team_members` write in any committee action, a guard before every service client, an audit row per event, both-locale revalidation |
| `lib/committee/roster.ts` + `lib/team/roster.ts` tests | each adapter keeps its page's order, drops empty groups, picks the right headline (and says which kind), offers no profile link without a slug, carries no contact field |
| `components/about/PeopleRoster.test.tsx` | groups render in order with `group-<key>` anchors, leadership first, every profile link's accessible name contains its visible label, a missing photo or field draws initials or nothing — never a placeholder face or "N/A" |
| `lib/committee/presentation.test.ts` | the chart's tiers (one row per leadership office-holder, one per grid group, keyed on layout never role text), the group-card glyphs, and that the Head's message stays hidden without text AND a published signer — including the shipped empty default |
| `e2e/committee.spec.ts` | one chart node per published seat, leadership tier first, draft hidden, node links reach the canonical staff page, group cards lead to the team roster, the message stays hidden, chart title in both scripts on /km, canonical + hreflang, ItemList counts only published seats, no overflow at 390px in either locale |
