# Content metrics: how one record is read

Migration `0193_content_metrics.sql`. The data for the metrics pages in
`docs/admin-redesign/PLAN.md` (steps B2 to B4). `lib/metrics/content-metrics.ts` reads it for
`/admin/books/[id]/analytics` and, reduced, for the public metrics pages.

## What a view records

| Field | Where from | Values |
|---|---|---|
| `entry_class` | the browser, on the landing page (`docs/seo/ENTRY-CLASS.md`) | search, social, referral, direct, internal |
| `country` | Cloudflare's `cf-ipcountry` | two letters; NULL for unknown and Tor |
| `device` | the User-Agent, read and dropped | phone, tablet, computer |
| `locale` | the page's language | en, km |

`lib/analytics/view-audience.ts` decides country and device. An address, a city
or a User-Agent is never stored. `VIEW_AUDIENCE=off` stops both; the columns
stay NULL. An iPad on its default setting presents itself as a Mac and counts as
a computer.

## The daily table

`content_daily_metrics` has one row per record per Phnom Penh day.

- `viewers`: one person counts once a day. A signed-in reader is their account;
  an anonymous one is the daily session hash, which rotates at 07:00 Phnom Penh
  time, so someone reading across that hour counts twice.
- `views`: every view, repeats included. Same meaning as `daily_content_views`.
- `reader_opens`, `downloads`: people, once a day each.
- `by_entry`, `by_country`, `by_device`, `by_locale`: the viewers, split by their
  first view that day. Anyone with nothing recorded is absent, so the parts can
  add up to less than `viewers`. Show the difference as "not recorded".

Summing `viewers` over days counts reader-days, not different people. Never label
such a sum "unique readers".

`books.view_count` is a different number: a lifetime counter, once per rolling 24
hours. It will not equal the sum of `viewers`.

## Same readers

`content_co_readers` pairs records opened by the same readers in the last 180
days: the account across the window, or the session hash within one day. Pairs
under 3 readers are not stored. Anyone who opened more than 40 records is left
out. It does not know whether a record is still published: filter when reading.

## When it runs

`/api/cron/cleanup` (03:00 Phnom Penh) recomputes the last 7 days, before any
retention purge. Running it twice gives the same answer. Never recompute a day
whose raw logs have been reduced: the row would shrink to what is left.

## Rules for the pages

- Read it on the server with the service client. Both tables refuse browsers.
- On a public page hide any group with fewer than 5 viewers (next section).
- Country and device start on the day 0193 is deployed. Say "collecting since",
  with that date, rather than drawing zeros before it.
- Reading time and citations are not recorded. Leave those sections out.

## The public pages

| Record | Address (Khmer under `/km`) | Counted |
|---|---|---|
| Book | `/books/[slug]/metrics` | views, opens, downloads, reading |
| Thesis | `/theses/[slug]/metrics` | views, opens, downloads |
| Article | `/journals/articles/[slug]/metrics` | views |
| Journal | `/journals/[slug]/metrics` | views of its published articles |

Steps B3 and B4. Off unless `PUBLIC_METRICS=on` (exactly): the pages then answer
404 and neither the record pages nor the admin link to them. The variable is read on every request, so on the
server set it in `.env` and restart; no new build is needed. Record pages are
cached for an hour, so the link on one can appear or go up to an hour later.

- **Which books.** Published ones, as on the book page. A members-only book has
  its page, without the "Read online" button.
  Theses, articles and journals follow their own pages in the same way. A record
  with a new address redirects (308) to the metrics there.
- **What is left out.** Opening an article or going to its publisher is not
  counted per day, and reading progress exists for books only, so those pages do
  not mention them. A thesis or article shows "Also opened" only when it has
  records to name.
- **A journal is a sum.** Its figures add up its published articles
  (`lib/metrics/public-journal.ts`). Someone who opens two articles on one day
  counts twice, and views of the journal's own page are not recorded; the page
  says both. A country or source goes past what the articles' own pages show
  only by a whole group of 5 (`toPublicSum()`), so subtraction finds nobody.
- **What leaves the server.** `toPublicMetrics()` in `lib/metrics/public.ts`
  builds it field by field, inside the cached read:
  - countries, sources, devices and languages with fewer than 5 views join the
    views that recorded nothing. If that rest would itself be under 5, the
    smallest named group joins it, so that subtraction finds nobody;
  - related books need 5 readers in common; reading needs 5 signed-in readers;
  - reading goes out as shares to the nearest 10%, without the number of readers
    or of those who finished;
  - the busiest hour is not read at all;
  - under 20 views only the totals are sent.
- **What 5 means.** The daily table counts one person once a day, so five views
  can be one person on five days. It cannot tell, by design.
- **Rank.** "Number 2 of 9" uses `books.view_count` within the category. It shows
  only for the first ten, in the upper half, among five books or more.
- **Cache.** One hour, with the tags of every collection the page names.
- **Search engines.** `noindex, follow`, canonical to itself, not in a sitemap,
  no structured data, and no hreflang, as for every noindex page
  (`lib/seo/alternates.ts`).
- **Styles.** `app/public-metrics.css` gives the shared sections the public
  colours, dark theme included. The page loads the css itself.
