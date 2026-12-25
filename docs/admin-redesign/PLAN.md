# Admin redesign and content metrics: build plan

Every step below is built. New admin pages follow the same shell, parts and
styles.

The approved mockup is a design canvas kept outside this repository. Match its
layout, colour and motion with the app's own components. Never copy its markup,
inline styles or sample data into the app.

## Decisions

- **Fonts.** Admin: Times New Roman with Koh Santepheap for Khmer, and Tinos as
  the fallback where Times New Roman is missing (Android). Public pages keep the
  site's Crimson Pro, Inter and Hanuman.
- **Country.** Recorded as a two-letter code only (`docs/CONTENT-METRICS.md`).
- **Metrics.** Admins see them first (B2), the public after (B3).

## Steps

Each step is its own branch from `main` and its own pull request.

| Step | Scope | Routes |
|---|---|---|
| B1 | Metrics data | none: migration 0193, view logging, nightly job |
| A1 | Shell and shared parts | `components/admin/AdminSidebar.tsx`, `components/admin/shell`, `components/admin/kit`, `app/admin-shell.css` |
| A2 | Dashboard | `/admin` (Overview, Content, Search & Discovery, Audience, System & Operations) |
| A3 | Daily work | `/admin/inbox`, `/admin/book-requests`, `/admin/review` |
| B2 | Admin book analytics | new page, opened from `/admin/books` |
| B3 | Public book metrics | new `/books/[slug]/metrics`, behind a server switch |
| A4 | E-books | `/admin/books` and `upload`, `featured`, `duplicates`, `retired-urls`; `/admin/edit/[id]` |
| A5 | Catalog | `/admin/catalogs` and `add`, `edit`, `review`, `review/duplicates`, `koha-sync`, `library-cards` |
| A6 | Content | `/admin/posts`, `/admin/paths`, `/admin/announcements` with `templates`, `/admin/homepage-photos` |
| A7 | Insights | `/admin/search-insights`, `/admin/data-quality` |
| A8 | Administration | `/admin/team`, `users`, `memberships`, `roles`, `system-settings`, `security`, `logs`, `storage`, `profile` |
| B4 | Thesis, article and journal metrics | new pages beside the public records |
| B5 | Book page | `/books/[slug]` |
| A9 | Clean-up | unused styles and components, docs |

The thesis pages, public and admin, belong to the thesis redesign
(`docs/thesis-redesign/`). The journal pages are done
(`docs/JOURNALS-REDESIGN.md`). Both only inherit the new shell.

## Must not change

- Who may open or do what: `lib/admin/access-policy.ts` and its tests.
- Admin addresses, and the filters kept in them.
- Indexing, structured data and the `/km` addresses of public pages.
- Reduced motion: every animation has an off state.

## Where the styles live

| File | Used by |
|---|---|
| `app/admin.css` | colour, size and chart tokens, tables, forms, uploads |
| `app/admin-shell.css` | sidebar, top bar, page header, buttons, dialogs, badges |
| `app/admin-<area>.css` | one area each, loaded by the pages of that area |

Some class names are put together in code from a size, such as
`cat-box--${size}`. Search for the first part of a name before deleting it.
