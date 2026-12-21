# Security Monitoring

_How the PTEC e-Library detects suspicious activity, decides what is worth
telling a human about, and records what happened. Written 2026-08-31._

**Read this with `ALERT-CATALOG.md` open.** The catalog is the POLICY — what
counts as Sev 1, what the thresholds are, who owns each alert, and when it is
considered recovered. This document is the MECHANISM that makes that policy
executable. Where the two disagree, the catalog wins and the code is wrong.

---

## 1. Why this exists

Before this system, every security event in the app was a `console.warn` line
(`lib/security-log.ts`). On the ZimaOS container those land in Docker's default
json-file log driver and rotate away, and the aggregator `MONITORING.md` §Log-
based alerts assumes ("wire these filters wherever logs land") was never set
up.

The consequence, measured in `SECURITY_MONITORING_AUDIT.md`: **all twelve
alerts in the catalog's Security section described thresholds against data
nobody kept.** None of them could fire. Separately, `uptime.yml` sent a Sev 1
on every failing run every 15 minutes with no recovery message, so a
three-hour outage produced twelve identical 🚨 messages.

---

## 2. The three nouns

Getting these confused is how monitoring systems become unusable.

| | What it is | How many | Alerts? |
|---|---|---|---|
| **Event** | One thing that happened | Thousands/day | Never |
| **Finding** | A threshold was crossed | A few/week | Never directly |
| **Incident** | The durable record a human is told about | A few/month | Once, then on escalation, then on recovery |

100 failed logins = 100 events → 1 finding → 1 incident → **1 Telegram
message**, and one recovery message when it stops.

---

## 3. Pipeline

```
REQUEST PATH (synchronous, must stay fast)
  logSecurityEvent()                 lib/security-log.ts
    → normalizeEvent()               severity, risk, fingerprint, scrub
    → console.warn (JSON line)       unchanged contract, evt:"security"
    → in-process spike counter       catches a burst inside one second
    → sink: buffer + batch insert    lib/security/sink.ts — an array push

DETECTION PASS (out of band, every 5 min: ptec-security-scan.timer on the box,
                cron.yml as the off-box backstop)
  GET /api/cron/security-scan
    → flush the sink buffer
    → load the window (60 min) + live incidents + baselines
    → detect()                       lib/security/detect.ts, 16 detectors
    → correlate()                    parent/child narrative
    → open or update incidents       DB enforces one live per fingerprint
    → decideAlert()                  lib/security/incident-policy.ts
    → notifyIncident()               lib/security/notify/telegram.ts
    → decideRecovery() + notify
    → check the alert pipeline's own health

SURFACES
  /admin/security                    posture, KPIs, timeline, coverage
  /admin/security/incidents          list, filters, pagination
  /admin/security/incidents/[ref]    evidence, deliveries, response, audit
  /admin/security/events             raw explorer, request-id tracing
```

**Detection is out of band on purpose.** "10 failures in 15 minutes" cannot be
answered by the request that produced the tenth without querying the other
nine, and doing that inline would put a range scan on every rate-limited
request. The request path writes one buffered row; the pass does the thinking.

---

## 4. What is detected — and what is not

### Detected (a real signal exists)

| Threat | Detector | Source | Sev |
|---|---|---|---|
| Brute force | `brute_force` | `login_failed` grouped by account | 2 |
| Credential stuffing | `credential_stuffing` | `login_failed` across accounts, one client | 2 |
| MFA failure spike | `mfa_failure_spike` | `mfa_failed` | 2 |
| Sign-in after failures | `auth_success_after_failures` | `login_succeeded` after a run of failures | 1 admin / 2 public |
| Authorization probing | `authorization_probing` | `auth_forbidden`, `mfa_required` | 2 |
| Privilege escalation | `privilege_escalation` | `privilege_change` to admin/super_admin | 1 super / 2 admin |
| Rate-limit storm | `rate_limit_storm` | `rate_limited` per route | 2; search and catalogue 3 → 2 → 1 (§5) |
| Download abuse | `rate_limit_storm` (delivery) | `rate_limited` on file routes | 3 |
| CAPTCHA storm | `captcha_storm` | `captcha_failed` | 3 |
| Route enumeration | `enumeration` | unmatched `/api/*` requests | 3 |
| Injection patterns | `injection_pattern` | signature classes on query/path | 3 |
| Upload abuse | `upload_abuse` | `upload_rejected` | 3 |
| Malware | `malware_upload` | `virus_scan_blocked` (any) | 2 |
| Scanner failing open | `malware_upload` | `virus_scan_error`/`skipped` | 2 |
| Cron secret probing | `cron_secret_guessing` | `cron_auth_failed` (any) | 2 |
| Limiter degraded | `rate_limiter_degraded` | 2+ heartbeats in 10 min | 2 |
| Lockdown active | `lockdown_active` | `lockdown_blocked` | 3 |
| Event burst | `security_spike` | in-process spike detector, one incident per bursting event type | 2 |
| Alert pipeline broken | pipeline check | `alert_deliveries` | 2 |

### NOT detected, and why

Stating these plainly is the point. A dashboard that shows "0 WAF events"
reads as "no attacks"; it actually means "we are not looking".

| Not detected | Why |
|---|---|
| **WAF spikes, DDoS indicators** | No Cloudflare API credentials are configured (decision D3). The adapter boundary is typed and the dashboard says "not configured" rather than showing a zero. |
| **404 probing outside `/api`** (`/wp-admin`, `/.env`, `/.git/config`) | These are handled by middleware, which runs in the Edge runtime where the durable sink is not registered, and the global 404 page is deliberately static and reads no headers. Counting them would need either an extra internal request per 404 — amplification during exactly the flood you don't want to amplify — or making the 404 page dynamic, undoing a documented performance decision. Cloudflare already sees and can block these at the edge; that is the right layer. |
| **Impossible-travel / geo anomalies** | Only a two-letter country code is stored (§8), and no detector reads it. `ip_hash` is a daily-rotating keyed hash by design, so cross-day correlation is impossible on purpose. |
| **OAuth sign-in failures** | Google OAuth is a top-level redirect; a failure happens at Google, not here. |
| **Session hijacking / token theft** | No signal distinguishes a stolen session cookie from a legitimate one. |

---

## 5. Severity and risk

Severity comes from `ALERT-CATALOG.md` and is pinned by
`lib/security/model.test.ts`. Delivery follows the catalog exactly:

| Sev | Meaning | Channel |
|---|---|---|
| 1 | Critical — act immediately, any hour | Telegram |
| 2 | High — same working day | Telegram |
| 3 | Medium — next working day | Dashboard |
| 4 | Informational | Dashboard |

Risk (0–100) is a **sum of named weights**, and every incident carries the
sentence explaining its own score. There is no model and no heuristic:

```
anchor(event type)
  + volume        log-scaled, capped at 25 — 1000 events is not 100x the risk of 10
  + surface       +20 super_admin, +12 admin, +10 cron/service-role, +8 auth
  + result        +15 if it SUCCEEDED where failure was expected; -5 if blocked
  + actor         +10 if an admin acted
  → clamp 0..100
```

Bands: `0–29 LOW · 30–59 MEDIUM · 60–79 HIGH · 80–100 CRITICAL`.

**Severity is raised above the catalog's floor only when the evidence includes
something that WORKED — never by volume alone.** An earlier version escalated
12 blocked admin sign-in attempts to Sev 1, i.e. "act immediately, any hour".
Paging a librarian at 03:00 because a scanner failed twelve times is how a
channel stops being read.

### The rate-limit storm rule

A storm on search or the catalogue that the limiter is refusing hurts nobody
but the client being refused, so it does not page. `stormSeverity()` in
`detect.ts` decides, first match wins:

1. **Sev 1** if the limiter is degraded (2+ heartbeats in 10 min), or
   `site_down`/`dependency_degraded` was recorded during the storm.
2. **Unchanged** on any other route: downloads, auth, admin, uploads, cron.
3. **Sev 2** if less than `RATE_LIMIT_STORM_REFUSED_RATIO` was refused.
4. **Sev 2** at `DISTRIBUTED_CLIENT_THRESHOLD` or more distinct clients.
5. **Sev 2** past `RATE_LIMIT_STORM_ESCALATE_FACTOR` × `RATE_LIMIT_ALERT_THRESHOLD`
   refusals, or after `RATE_LIMIT_STORM_ESCALATE_SECONDS`.
6. Otherwise **Sev 3**, sent once without a sound.

Two limits of the evidence, stated because the numbers invite over-reading:

- **There is no direct 5xx signal in the event stream.** "No user impact" means
  none of the three proxies above fired, not that every page answered.
- **"Refused" is a share of recorded security events** from the storm's
  clients, not of all their requests. Successful requests are not recorded.

### Attacker summary

`computeProfile()` (`lib/security/profile.ts`) reduces a finding's evidence to
distinct clients, the busiest client's share, peak and average rate, agent
families, countries, a pattern label (`one bot (concentrated)`, `several
clients`, `distributed`) and the refused share. It is stored on the incident's
`metadata.profile` and re-validated by `readProfile()` on every read. Telegram
and the incident page render the same `profileFacts()`, so they cannot disagree.

---

## 6. Deduplication, suppression, recovery

**Fingerprints** are the dedupe key: `auth_attack:admin`, `privilege:<user-id>`,
`rate_limit_storm:/api/search`, `malware:uploads`. They deliberately exclude
the client address, so an attacker rotating IPs collapses onto one incident
instead of multiplying them.

**At most one live incident per fingerprint is a DATABASE guarantee** — a
partial unique index in migration 0127, `WHERE status NOT IN (recovered,
closed)` — not application logic. Two concurrent passes cannot both open one.

**Alerting rules**, in the order an operator would reason:

1. Alerting on at all? (`SECURITY_ALERTING_ENABLED`)
2. Silenced by an operator? → suppress, say how long is left
3. Does a parent incident already explain this? → suppress, name the parent
4. Severe enough for the channel? (Sev 3/4 → dashboard only)
5. First detection? → **alert**
6. Strictly more severe than when we last spoke, and past the cooldown (which
   runs only after a message that made a sound)? → **escalate**
7. Otherwise → continuing incident. Send nothing; edit the original message
   if what it says has changed.

**The one Sev 3 that is sent.** A storm downgraded by the rule in §5 sends one
message with `disable_notification`, so there is a thread for an escalation or
recovery to reply to. Every other Sev 3 stays on the dashboard. If the storm
later escalates, the Sev 2 reply makes a sound and is sent on the next pass: a
silent message does not start the cooldown (owner decision, 2026-12-21). That
reply does start it, so at most one message per incident skips the wait.

Rising *risk* at the same severity is **not** an escalation. Risk drifts upward
with volume on every pass; alerting on that would reproduce the every-tick spam
this system exists to stop.

**Recovery** is `INCIDENT_RECOVERY_QUIET_SECONDS` (30 min default) with no new
**events** — measured from raw events, not from findings, because a detector
stops producing findings as soon as an attack drops below its threshold while
the attack continues. Exactly one recovery message, and only for an incident
somebody was actually told about.

Recovery language is deliberately weak: *"no further events within the quiet
period"*, never "threat neutralised". Quiet is evidence that it stopped, not
evidence that we stopped it.

**Suppression pairs** (`SUPPRESSION` in `detect.ts`): a live
`site_down:production` suppresses dependency, limiter and abuse children; a
live `auth_attack:admin` suppresses `auth_attack:public`.

**Spikes** (`spikeSuppressor` in `detect.ts`): the fingerprint names the
bursting type (`security_spike:<type>:<route>`), so a login burst and a search
burst are two incidents. While a durable incident on the same service already
counts that event type (`SOURCE_EVENT_TYPES`), the spike is recorded, linked as
its child and not sent. The parent's message gains a `Related:` line instead.
A spike never becomes the parent of a durable incident.

**Correlated children** (`parentSuppressor` in `detect.ts`): a child that
`correlate()` linked to a parent is not notified while that parent is live
**and on the same service**. Correlation is by time window alone, so a child
on a different service (a sign-in attack during a search storm) still alerts.
Before 2026-12-20 the console labelled every child "suppressed" but the alert
decision never looked at the link, so a storm and its own in-process burst
paged twice (SEC-20261220-001/002).

**Reads are paged.** PostgREST caps one response at 1,000 rows
(`PGRST_DB_MAX_ROWS`), and `.limit()` does not override it. The detection
pass and the console read `security_events` through `fetchAllPages()`
(`lib/security/paginate.ts`); before that, a storm larger than 1,000 events
was silently cut to its newest 1,000.

**Scheduling.** GitHub Actions throttles frequent schedules: on 2026-12-20
the `*/5` schedule fired only every 1–3 hours, so incidents opened late and
did not recover. `deploy/ptec-security-scan.timer` runs the pass on the box
every 5 minutes (installed by `deploy/install.sh`); `cron.yml` stays as the
backstop for when the box is down. Check it with
`systemctl list-timers ptec-security-scan.timer` and
`journalctl -u ptec-security-scan.service -n 20`.

---

## 7. False-positive control

The catalog's hygiene rule 4 — "no per-user-error alerts" — is enforced by
tests that run first in `detect.test.ts`. Each of these produces **nothing**:

- one failed login · one rate limit · one CAPTCHA failure · one rejected
  upload · one 404 · one signature match · one degraded-limiter blip
- a user mistyping their password four times
- a user who mistypes twice and then signs in
- 500 rate-limit events from a DNS-verified Googlebot

`INJECTION_THRESHOLD` defaults to 3, not 1, precisely because the signature
regexes have false positives: a library search for a database textbook
legitimately contains "UNION SELECT". Verified crawlers are excluded from every
volume detector using the existing DNS reverse+forward check in
`lib/security/crawler.ts` — a spoofed User-Agent does not get the exemption.

---

## 8. Privacy

**Never stored, anywhere in this system:** passwords, tokens, cookies, session
identifiers, API keys, raw IP addresses, email addresses, message bodies, note
contents, search query text, or matched attack payloads.

**Stored instead:**

| Instead of | We store |
|---|---|
| the client's IP | `ip_hash` — daily-rotating HMAC (the scheme 0087/0090/0094 already use). Groups a client's events within a day; cannot be correlated across days. |
| the attacked email | the account's internal profile UUID, or `unknown:<12-hex>` for an address with no account |
| the browser's User-Agent | a **family** label from a closed list (`python-requests`, `headless-chrome`, `browser`, …), computed when the event is written |
| where the client is | Cloudflare's two-letter `cf-ipcountry`, and only while country capture is on (§10). No city, region or coordinates |
| the matched payload | a signature **class** (`sqli.union`, `traversal.dotdot`) |
| the provider's error text | a reason class (`invalid_credentials`, `captcha_rejected`) |

Three layers enforce it: `sanitizeText`/`sanitizeMetadata` scrub on the way in
(forbidden keys are **dropped**, not redacted — a redacted password is still a
record that one was passed); `checkSafeForTelegram()` gates every outbound
message against nine leak classes; and a detector composing something unsafe is
logged as a bug rather than silently sent.

**A client in a message or on the incident page is a handle:** `#` plus the
first four characters of the day's `ip_hash`. It tells an operator "the same
client" within one day and nothing the next day.

**A blocked message is worse than a redacted one.** The gate redacts and sends
anyway, because an operator who is not told an incident opened is worse off
than one told with a field blanked out.

---

## 9. Telegram

**One bot, one chat, one vocabulary.** `scripts/ops/alert-telegram.mjs` remains
the sender for box jobs and GitHub Actions (Node builtins only, credentials
from a `.env` file on disk). `lib/security/notify/telegram.ts` is the app-side
sender, needed only because the production container has env vars but not the
repo. `lib/security/notify/format.test.ts` reads the CLI's source and fails if
the severity tags, HTML escaping, timezone or parse mode ever drift apart.
`.github/actions/telegram-alert` is the third caller, sharing the same format.

**One message per incident, edited in place.** The first alert's `message_id`
is stored on its `alert_deliveries` row (migration 0188). Each pass re-renders
that message and calls `editMessageText` only when the text changed, so its
event count, status, "last seen" and related incidents stay current without a
new notification. "Last seen N min ago" moves with the clock, so a live
incident is normally edited once per pass. Edits are not deliveries: they write
no row and never touch `alert_count`. If the message was deleted in Telegram,
editing stops for that incident; a failed edit never throws and never causes a
new send. Escalation and recovery are **replies** to the original.

**What the recovery message adds:** duration, total events, peak rate, distinct
clients, the refused share, and the **role** of whoever acknowledged it, never
their name.

**Buttons are links.** Open incident, Acknowledge, Silence 1 h and, when there
is a top client, Block client. Each opens the incident page with `?action=`,
which opens a confirm dialog. **Nothing happens on page load**: a URL can be
previewed, forwarded or reloaded. The confirming click runs the same guarded,
audited server action as the page's own controls. Buttons are left out when the site URL is
not https, because Telegram rejects the whole message otherwise. An admin who
is signed out lands on the login page and has to tap the button again.

**Commands are deliberately not implemented** (decision D2). Acknowledge,
resolve and silence live in `/admin/security`, which already has
authentication, an enforced second factor, per-role permissions and an audit
trail. A chat message has none of those. Telegram is a notification surface,
not a root shell.

**Suggested next step.** Every alert ends with one sentence taken from the first
runbook step for its type. The incident page shows the same sentence.

**Language.** By default a message opens with a one-line Khmer summary and
continues in English. `km` translates the labels, the summary and the next step
too. The incident reference, route, severity, numbers and detection reason stay
in Latin script in every mode, so they match the console and the runbooks. The
strings live in `INCIDENT_COPY` and `MESSAGE_WORDS` in `notify/format.ts`. A
Khmer string marked `REVIEW: Khmer wording` has not been approved by library
staff yet.

### Set up topics

Topics let people mute SEO checks without muting attacks. It is a one-time
change by a group admin, and nothing breaks before it is done: with no topic
set, every message goes to the main chat.

1. In Telegram, open the ops group → **Edit** → **Topics**, and turn it on.
2. **Check the chat id.** Turning topics on can convert a basic group into a
   supergroup, which has a new id starting with `-100`. If it changed, update
   the chat id in the box's `.env` and in the GitHub Actions secrets.
3. Create four topics: `🚨 Security`, `🌐 Uptime`, `🔎 SEO / entity checks`,
   `📊 Digests`.
4. Get each topic's id: open the topic, copy the link of any message in it, and
   take the **middle** number. `https://t.me/c/1234567890/42/57` is topic `42`.
5. Put the ids in the box's `.env` as `TELEGRAM_TOPIC_SECURITY`,
   `TELEGRAM_TOPIC_UPTIME`, `TELEGRAM_TOPIC_SEO` and `TELEGRAM_TOPIC_DIGEST`,
   then restart the container.
6. Add the same four names as GitHub repository **variables** (Settings →
   Secrets and variables → Actions → **Variables**, not Secrets). The workflows
   read them from there.
7. Test each one:
   `node scripts/ops/alert-telegram.mjs --test --topic uptime`.

| Topic | What goes there |
|---|---|
| Security | Incidents, escalations, recoveries, secret scan, CodeQL, a failing detection pass |
| Uptime | Uptime probes, CI on main, migrations, publish and cleanup jobs, backups, self-hosted Supabase |
| SEO | Entity verification, subject gate |
| Digest | The daily and weekly security digest |

If a topic is deleted or its id is wrong, all three senders resend that message
to the main chat. A mistake here costs tidiness, never an alert.

### Daily and weekly digest

Every day at 08:00 Phnom Penh one message covers the calendar day before: new
incidents by severity, every Sev 3 and Sev 4 incident by reference, the most
targeted routes, the top client pattern, what is still open, and how many
alerts were sent or failed. Monday's message adds the last seven days against
the seven before, the median time to acknowledge, and any alert that fired more
than three times with nobody acting on it: the candidates for retuning
(catalog hygiene rule 5).

- **It is sent on quiet days too.** A morning without a digest means something
  is broken.
- **Two schedulers, one message.** `deploy/ptec-security-digest.timer` runs on
  the box at 08:00; `cron.yml` calls the same route at 08:30 as the backstop.
  `/api/cron/security-digest` looks for today's sent `digest` row in
  `alert_deliveries` before doing anything, so the second caller finds nothing
  to do. A failed send leaves no such row and is tried again.
- **It never guesses.** If any table cannot be read, nothing is sent and the
  route answers 500. An outage must not read as "no incidents".
- "Nobody acted" means no acknowledgement and no `admin_audit_log` row for any
  of those incidents.

Check the timer with `systemctl list-timers ptec-security-digest.timer`, and
its last run with `journalctl -u ptec-security-digest.service -n 20`.

### If Telegram fails

The incident is already persisted; every attempt is
recorded in `alert_deliveries` with an error class (never the provider's body);
retryable classes are retried up to `SECURITY_ALERT_MAX_ATTEMPTS`, a 400 is not
(it will be a 400 forever); `alert_count` is incremented **even on failure**, so
a broken channel cannot cause the same alert to be re-sent every five minutes;
and a run of failures with no successes opens an `alert_pipeline_degraded`
incident (§41 of the brief — the monitoring monitors itself).

---

### Blocking a client

An administrator can refuse one client for 1 hour, 6 hours or the rest of the
day, from an incident page (or the alert's Block client button). The list of
active blocks, each with **Remove**, is on `/admin/security`.

- **Who can be blocked.** One of the five busiest clients in that incident's
  evidence, seen today. The browser sends the id of a recorded event and the
  server reads the client from it, so the console cannot block an arbitrary
  visitor. The connection the administrator is using is refused, because a
  campus usually shares one address.
- **How long.** Never past 07:00 Phnom Penh time (00:00 UTC). The key is the
  daily client hash, which changes then; `security_blocks` (migration 0189)
  has a CHECK that says so.
- **Where it applies.** Every rate-limited public route: search, suggestions,
  files, downloads, full-text PDFs, citations, exports, OAI-PMH, the contact
  form and public sign-in. The answer is 429 with `Retry-After` and one plain
  sentence. **It does not apply to** the admin panel, admin sign-in and the
  second factor (a mistaken block must be removable), a signed-in reader's own
  data, the AI assistant (per-account quota), or ordinary pages, which are
  prerendered and never reach the limiter.
- **How it is checked.** Inside the rate-limit call itself:
  `check_rate_limit_and_block()` looks the block up and counts the request in
  one round trip. Nothing is cached, so adding or removing a block takes
  effect on the client's next request. A blocked request spends no quota.
- **Who is never refused.** A search crawler that passes the DNS proof in
  `lib/security/crawler.ts`, and any address in `SECURITY_BLOCK_ALLOWLIST`. The
  allow-list is compared with the address before it is hashed and is never
  stored. The console cannot tell that a handle belongs to an allow-listed
  address, so such a block can be placed; it has no effect.
- **What is recorded.** `security_block_added` and `security_block_removed`,
  each beside an `admin_audit_log` row, and `security_block_hit`: the first
  refused request, then at most one event per client per
  `SECURITY_BLOCK_HIT_LOG_SECONDS` with the number since the last. Hits after
  the last event of a client that goes quiet are not reported. None of them
  opens an incident or feeds a spike.
- **What it does to the incident.** Blocked requests are no longer rate-limit
  refusals, so the incident can recover while the client is still trying. The
  recovery message then says how many clients are still blocked and until when.
- **When the database is down** blocks are not enforced and the in-memory
  limiter still applies.

Turn the whole feature off with `SECURITY_BLOCKING_ENABLED=false`. Existing
blocks then stop applying at once and can still be removed.

## 10. Configuration

Every value is an environment variable with a safe default, listed in
`.env.example` and defined in `lib/security/config.ts`. The ones worth knowing:

| Variable | Default | Meaning |
|---|---|---|
| `SECURITY_ALERTING_ENABLED` | `true` | Master off switch for outbound alerts |
| `SECURITY_ALERT_MIN_SEVERITY` | `2` | Only Sev ≤ this reaches Telegram |
| `ALERT_COOLDOWN_SECONDS` | `3600` | Minimum gap between alerts per incident, counted from the last one that made a sound |
| `INCIDENT_RECOVERY_QUIET_SECONDS` | `1800` | Quiet period before recovery |
| `AUTH_ATTACK_THRESHOLD` | `10` | Failures on one account → brute force |
| `CREDENTIAL_STUFFING_ACCOUNTS` | `5` | Accounts from one client → stuffing |
| `RATE_LIMIT_ALERT_THRESHOLD` | `100` | Catalog: rate-limit-storm >100/h |
| `RATE_LIMIT_STORM_REFUSED_RATIO` | `0.95` | Refused share a search/catalogue storm needs to be Sev 3 |
| `RATE_LIMIT_STORM_ESCALATE_FACTOR` | `5` | Sev 3 → 2 past this multiple of the rate-limit-storm threshold |
| `RATE_LIMIT_STORM_ESCALATE_SECONDS` | `7200` | Sev 3 → 2 once the storm has lasted this long |
| `DISTRIBUTED_CLIENT_THRESHOLD` | `50` | Distinct clients that read "distributed"; such a storm is never downgraded |
| `SECURITY_CAPTURE_COUNTRY` | `true` | Store the two-letter `cf-ipcountry` on security events |
| `CAPTCHA_STORM_THRESHOLD` | `50` | Catalog: captcha-storm >50/h |
| `INJECTION_THRESHOLD` | `3` | >1 on purpose — signatures false-positive |
| `TELEGRAM_TOPIC_SECURITY` `TELEGRAM_TOPIC_UPTIME` `TELEGRAM_TOPIC_SEO` `TELEGRAM_TOPIC_DIGEST` | unset | Forum topic ids; unset means the main chat (§9) |
| `SECURITY_ALERT_LANGUAGE` | `both` | `en`, `km`, or `both` (a Khmer first line, then English) |
| `SECURITY_DIGEST_ENABLED` | `true` | Send the daily and weekly digest |
| `SECURITY_DIGEST_RETUNE_THRESHOLD` | `3` | Weekly: name an alert that fired more often than this with no operator action |
| `SECURITY_BLOCKING_ENABLED` | `true` | Enforce client blocks; `false` refuses nobody and keeps the records |
| `SECURITY_BLOCK_ALLOWLIST` | empty | IPs and CIDRs that are never blocked. Environment only, never stored |
| `SECURITY_BLOCK_HIT_LOG_SECONDS` | `300` | At most one `security_block_hit` event per blocked client per this |
| `SECURITY_BLOCK_RETENTION_DAYS` | `180` | How long an expired block stays on record |
| `SECURITY_EVENT_RETENTION_DAYS` | `180` | Purged by `/api/cron/cleanup` |

Retention: events, deliveries and baselines are purged daily. **Incidents are
kept** — they are the institutional record of what happened to this library,
they are low-volume by construction, and a deleted incident takes its
post-incident review with it.

---

## 11. Operating it

**Daily** — glance at `/admin/security`. A green posture that cannot say why it
is green is a bug; the banner always carries its reason.

**When a Telegram alert arrives:**
1. Open the incident link in the message.
2. Read the detection reason — it carries the numbers that fired.
3. Follow the runbook link.
4. Acknowledge (records who is on it), then investigate/mitigate.
5. If you need quiet while you work: silence for 1/4/24 h. Detection and
   recording continue; only the notifications pause.
6. Close with a note. An incident closed with no word about why teaches
   nothing at the next review.

**Weekly (catalog hygiene rule 5)** — Monday's digest names anything that fired
more than three times without action. Retune it. Raise the threshold in the environment or fix the
root cause; never mute the channel.

**Verify the alert path** any time: `node scripts/ops/alert-telegram.mjs --test`.

**Run a detection pass by hand:**
```bash
curl -H "Authorization: Bearer $CRON_SECRET" \
  https://library.ptec.edu.kh/api/cron/security-scan
```

**Turn alerting off for a maintenance window:** set
`SECURITY_ALERTING_ENABLED=false` and restart. Detection and recording
continue; deliveries are recorded as `skipped` with the reason.

---

## 12. Testing

| Suite | What it protects |
|---|---|
| `lib/security/model.test.ts` | Severity matches the catalog; risk bands; fingerprint stability; sanitization; signature classes |
| `lib/security/detect.test.ts` | The false-positive contract first; every detector's threshold; suppression; correlation |
| `lib/security/incident-policy.test.ts` | Dedupe, escalation, cooldown, recovery-once, the state machine |
| `lib/security/notify/format.test.ts` | Nine leak classes refused; CLI parity; message content |
| `lib/security/notify/format.phase2.test.ts` | Every incident type has a Khmer and an English summary and a next step; each language passes the privacy gate |
| `lib/security/notify/topics.test.ts` | Topic routing and the main-chat fallback in the app and the CLI; every workflow names a topic |
| `lib/security/notify/digest.test.ts`, `digest-run.integration.test.ts` | Digest content, one per day, retry after a failed send, nothing sent when a read fails |
| `lib/security/block-policy.test.ts`, `blocks.integration.test.ts` | A block's life: add, enforce, expire with the hash day, remove; allow-list and verified crawlers never refused; a blocked request never reaches the search; bounded hit events |
| `lib/security/block-boundary.test.ts` | Every metered public route asks about blocks; no admin surface does |
| `lib/security/sink.test.ts` | Batching, buffer bounds, degradation, no raw IPs |
| `lib/security/incidents.integration.test.ts` | The whole pipeline against an in-memory PostgREST double, including the twelve-failing-probes scenario |
| `lib/security/incidents.probe.test.ts` | The same against a REAL Postgres — opt-in with `SECURITY_PROBE=1` |

The probe suite earns its keep: it caught a bug the in-memory double accepted
(`security_incidents` had no `metadata` column, so the alert-count write failed
silently — meaning every pass would have re-sent the same alert).

```bash
npx vitest run lib/security                                   # unit + integration
SECURITY_PROBE=1 npx vitest run lib/security/incidents.probe.test.ts   # real DB
```

---

## 13. Known gaps

Honest list; none of these are papered over in the UI.

1. **No Cloudflare/WAF signal.** Needs a scoped read-only API token. The
   adapter boundary is typed and ready.
2. **Non-`/api` 404 probing is not counted** (§4).
3. **Baselines are declared but unpopulated.** The `security_baselines` table
   and the deviation logic exist and are tested; nothing writes rows yet.
   Detectors fall back to fixed thresholds, which is the correct behaviour
   until there is enough history — a baseline computed over three quiet hours
   would call every normal Monday an attack.
4. **The public login form still distinguishes "email not confirmed" from
   "invalid credentials"**, which confirms an address has an account. This is
   pre-existing behaviour, left unchanged here on purpose: silently altering a
   user-facing security policy is not this change's job. Collapsing both into
   one message is a small, separate change.
5. **The in-process spike counter resets on container restart.** It is the
   fast first stage only; the durable pass is the real detector.
6. **No email fallback channel.** If Telegram is down, the fallbacks are the
   GitHub Actions failure email and the dashboard.

---

## 14. Related documents

- `ALERT-CATALOG.md` — the policy this implements
- `MONITORING.md` — probes, log filters, dashboards
- `RUNBOOKS.md` — I1–I18 incident procedures
- `SECURITY_MONITORING_AUDIT.md` — the Phase 0 audit and the decisions taken
- `SECURITY-OPS.md`, `DDOS-PROTECTION.md`, `SECURITY-HEADERS.md`, `RLS-MATRIX.md`
