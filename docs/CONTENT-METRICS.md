# Content metrics: how one record is read

Migration `0193_content_metrics.sql`. The data for the metrics pages in
`docs/admin-redesign/PLAN.md` (steps B2 to B4). `lib/metrics/content-metrics.ts` reads it for
`/admin/books/[id]/analytics`.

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
- On a public page hide any group with fewer than 5 viewers.
- Country and device start on the day 0193 is deployed. Say "collecting since",
  with that date, rather than drawing zeros before it.
- Reading time and citations are not recorded. Leave those sections out.
