# Security alert Telegram bot: improvement plan

Status: **proposal, not implemented.** Written 2026-12-20 for review.
Scope: `PTEC E-Library-alert` bot, `/admin/security`, `lib/security/**`.

Related: `docs/SECURITY-MONITORING.md`, `docs/ALERT-CATALOG.md`,
`docs/RUNBOOKS.md` §I13, `docs/DDOS-PROTECTION.md`.

---

## 1. What prompted this

On 2026-12-20 at 17:48 Phnom Penh the bot sent two Sev 2 messages in the same
minute:

| Ref | Title | Events | Risk |
|---|---|---|---|
| SEC-20261220-001 | Rate-limit storm on one route (`/search`) | 987 | 70 |
| SEC-20261220-002 | Event burst: rate_limited | 260 | 65 |

Both describe **one** event: someone hammering search, and the rate limiter
refusing them. The operator got two "same working day" pages, no idea who or
how many clients were involved, and no way to act from the phone except
"Open incident".

## 2. What the current system already does well (keep it)

- First detection alerts once; continuing events update silently; escalation
  re-alerts with a cooldown; recovery is announced once
  (`lib/security/incident-policy.ts`).
- Every delivery is recorded in `alert_deliveries`; a broken channel raises
  `alert_pipeline_degraded`.
- Strict privacy contract: no raw IPs, emails, tokens or payloads ever reach
  Telegram (`checkSafeForTelegram` in `lib/security/notify/format.ts`).
- Honest wording ("no further events", never "attack stopped").
- Operator actions (ack, investigate, mitigate, resolve, silence) live in the
  admin console with MFA and an audit log.

Nothing below weakens these. Every change goes through the same policy,
privacy gate and tests.

## 3. Root causes found in the code

| # | Finding | Where | Effect |
|---|---|---|---|
| F1 | `correlate()` links a weaker finding to a parent (`parent_incident_id`), but `decideAlert()` only consults the **static** `SUPPRESSION` list. A correlated child is still paged. | `detect.ts` `correlate`, `suppressorFor`; `incidents.ts` step 5 | The duplicate pair in §1 |
| F2 | The `security_spike` promoter is the in-process "fast first stage" of the same signal the durable detectors count. When a durable incident of the same type is live, the spike adds no information. | `detect.ts` `spikePromoter` | Second page for the same attack |
| F3 | All spike kinds in the last hour are folded into one finding with one fingerprint. A rate-limit burst and an auth-failure burst share an incident. | `spikePromoter` | Mixed incidents, confusing titles |
| F4 | A rate-limit storm whose every request was refused (`result: "blocked"`) is Sev 2 by default, the same as a storm on downloads or one that hurts real users. | `rateLimitStorm` | Over-paging; alert fatigue |
| F5 | Messages carry counts but no attacker shape: number of distinct clients, top client's share, user-agent family, country, request rate, peak. | `buildIncidentMessage` | Operator cannot judge "one bot" vs "distributed" |
| F6 | No action from the phone except a link. Telegram commands were deliberately not built (decision D2). | `SECURITY-MONITORING.md` §9 | Slow response |
| F7 | Updates are silent and recovery is a **new** message, not tied to the original alert. | `notify/telegram.ts` | Hard to follow a story in the chat |
| F8 | Delivery kind `digest` exists but nothing sends one. Sev 3/4 are "dashboard/digest" in the catalog, but there is no digest. | `notify/telegram.ts`, `ALERT-CATALOG.md` | Sev 3/4 are effectively invisible |
| F9 | Messages are English only. | `format.ts` | Khmer-speaking staff |
| F10 | Security, uptime and SEO/entity-verification alerts all share one chat with no separation. | screenshot; `.github/actions/telegram-alert` | Noise hides security |
| F11 | No app-level way to block a client; blocking is manual in Cloudflare, and the app only knows hashed IPs. | `DDOS-PROTECTION.md` §IP blocklist | "Block IP" cannot be one tap today |

### 3.1 Confirmed on the live console (2026-12-20, 22:40 Phnom Penh)

Checked `/admin/security` and both incident pages in the browser:

- **F12. The console says the child was suppressed, but it was sent.**
  SEC-20261220-002 shows "Child of SEC-20261220-001: notifications for this
  incident were suppressed while the parent was open", and SEC-…-001 lists it
  under "Suppressed child incidents". The same page shows "Alerts sent 1" and
  a `sent` Telegram delivery at 18:09. The console and the policy disagree.
  This proves F1 and is a bug to fix first.
- **F13. Neither incident has recovered.** Last event 18:02, still `OPEN`
  and "4h 51m (ongoing)" at 22:39, although the quiet period is 30 min.
  Either the 5-minute scan has not run since, or the recovery step keeps
  them alive (for example by matching later `rate_limited` events). To be
  checked in the cron run logs before building.
- **F14. Timeline hours look shifted.** The incident ran 17:48 to 18:02, but
  the hourly timeline shows 0 events at 17:00 and 18:00 and 1,058 at 19:00.
  Probably a time-zone bucketing bug in the chart. To be confirmed.
- **Supports the Sev 3 change:** 1,379 of 1,380 events in 24 h were "refused by
  an existing control". The limiter did its job.
- **The spike stage is noisy:** 400 `security_spike` events against 972
  `rate_limited` in 24 h.
- **Evidence rows carry no client info:** Request and Detail are empty for
  all 200 attached events, so there is currently nothing to tell one bot from
  many. That confirms F5 and means 1.4 needs a write-time change, not only a
  message change.
- Cloudflare WAF shows "Not configured", so edge DDoS signals are not ingested.

## 4. Proposed changes

### Phase 0: fix the bugs above (about 1 day)

- F12: make `decideAlert` honour `parent_incident_id` (same fix as 1.1), and
  add a test that replays 001 + 002 and expects one delivery.
- F13: find why recovery did not run; add a "scan last ran N min ago" line to
  Monitoring health so a stopped cron is visible.
- F14: fix the timeline buckets to Asia/Phnom_Penh if confirmed.

### Phase 1: less noise, more context (no new attack surface)

**1.1 Correlated children do not page (F1, F2).**
`decideAlert` gains a second suppression source: if the incident has a live
`parent_incident_id`, it is recorded and linked but not notified. The parent's
message gets a line: `Related: SEC-…-002 (Event burst, 260 events)`.
Add a dynamic rule: a `security_spike` whose `spikeType` matches the event
type of a live durable incident is suppressed by it.
Result for §1: **one** message instead of two.

**1.2 One spike incident per event type (F3).**
Fingerprint `security_spike:<spikeType>` instead of one combined finding.

**1.3 Severity tuning (F4).** New rules, each an env var in `config.ts`:

| Situation | Today | Proposed |
|---|---|---|
| Rate-limit storm on search/catalogue, ≥ 95 % refused, no 5xx rise | Sev 2 | **Sev 3** (digest) |
| Same, but > 5× the threshold or lasting > 2 h | Sev 2 | Sev 2 (escalate) |
| Storm on downloads / auth / admin routes | Sev 2 | Sev 2 (unchanged) |
| Storm while limiter is degraded, or site slow / 5xx rising | Sev 2 | **Sev 1** |
| Storm from ≥ 50 distinct clients (distributed) | Sev 2 | Sev 2 + "distributed" tag |

Escalation stays "strictly more severe", so this cannot create spam.

**1.4 Attacker summary in every message (F5), inside the privacy contract.**
Computed in the detector from the events already stored:

```
Clients   3 distinct · top client 91 % (#a3f9)
Rate      peak 42/min · avg 16/min
Agents    python-requests 88 %, curl 9 %, browser 3 %
Origin    KH 4 %, US 61 %, SG 35 %        (needs 1.5)
Pattern   one bot (concentrated)          | distributed
```

- `#a3f9` is the first 4 characters of the daily `ip_hash`, the same handle
  shown in the admin console, never the IP.
- User-agent is reduced to a **family** (`python-requests`, `curl`,
  `Go-http-client`, `headless-chrome`, `browser`, `verified crawler`) at
  write time. The raw string is not stored.
- "One bot" vs "distributed" is derived from top-client share and client
  count.
- The privacy gate gets tests proving none of these fields can leak an IP.

**1.5 Country capture (needs approval, see §6 Q2).**
Cloudflare already sends `cf-ipcountry`. Store the 2-letter code in event
metadata. It is coarse and widely considered non-identifying, but it is a
change to the privacy inventory, so it is opt-in
(`SECURITY_CAPTURE_COUNTRY=true`) and documented in
`PRIVACY-DATA-INVENTORY.md`.

**1.6 One message per incident, edited in place (F7).**
Store Telegram's `message_id` in `alert_deliveries`. While an incident is
live, the scan **edits** the original message (event count, status,
"last seen 3 min ago") instead of staying silent. Editing does not notify
anyone's phone, so the chat stays accurate with zero extra noise.
Escalation and recovery are sent as **replies** to the original message, so
the chat reads as one thread per incident.

**1.7 Better recovery message.** Add duration, peak rate, distinct clients,
share refused, and who acknowledged it (role, not name), e.g.
"Handled by: an admin at 18:02 · 100 % of requests were refused by the rate
limiter". Wording stays honest.

**1.8 Link buttons on every alert (F6, safe version).**
Telegram inline keyboard with **URL buttons only**:

`[Open incident] [Acknowledge] [Silence 1 h] [Block client]`

Each opens `/admin/security/incidents/<ref>?action=…`, which shows a
confirm dialog. Login, MFA, role checks and the audit log apply exactly as
today. No webhook, no bot token with write power, no new attack surface, and
decision D2 stands.

### Phase 2: digests, topics, Khmer, blocking

**2.1 Daily and weekly digest (F8).**
New cron at 08:00 Phnom Penh (01:00 UTC):

```
📊 Security digest — Mon 21 Dec 2026
Yesterday: 4 incidents (Sev 2: 1, Sev 3: 3) · all recovered
Most targeted: /search (1,247 refusals), /auth/login (38 failures)
Top pattern: one bot, python-requests, 3 clients
Still open: SEC-20261220-004 (acknowledged)
Alert health: 6 sent, 0 failed
🔗 Open console
```

Weekly version on Monday adds trends vs. last week and "fired > 3× without
action: consider retuning" (catalog hygiene rule 5, which is manual today).
Sev 3/4 incidents are delivered here instead of being invisible.

**2.2 Separate Telegram topics (F10).**
Turn the alert chat into a forum group with topics: `🚨 Security`,
`🌐 Uptime`, `🔎 SEO / entity checks`, `📊 Digests`. Each sender passes
`message_thread_id`. People can mute SEO checks without muting attacks.
Needs a one-time group change by an admin plus `TELEGRAM_TOPIC_*` env vars;
falls back to the main chat when unset. The CLI sender
(`scripts/ops/alert-telegram.mjs`) gets the same option and the parity test
covers it.

**2.3 Khmer / English (F9).**
`SECURITY_ALERT_LANGUAGE=en|km|both` (default `both`). In `both` the message
opens with a one-line Khmer summary, then the English details:

```
⚠️ SEV 2 — ការវាយប្រហារ: សំណើច្រើនពេកលើទំព័រស្វែងរក
Rate-limit storm on /search
…
```

Technical terms (incident ref, route, Sev) stay in English so they match the
console and runbooks. Strings live in a small dictionary in `format.ts`, with
a test that every key has both languages. Khmer wording to be reviewed by
library staff before launch.

**2.4 Block a client (F11).**
Recommended approach: **temporary block by daily hash**, inside the app.

- New table `security_blocks (ip_hash, reason, incident_id, created_by,
  expires_at)`. Max lifetime is the end of the current hash day, because the
  hash rotates daily. This fits the privacy contract: no raw IP is stored.
- The existing Postgres rate-limit check also checks the block list, so a
  blocked client gets `403`/`429` with no extra round trip on normal requests.
- "Block client" in the incident page (from the 1.8 button) blocks the top
  client(s) for 1 h / 6 h / rest of day, with confirm, audit log, and a
  `security_block_added` event. Blocks are listed and removable in the
  console.
- Verified crawlers (Google Scholar, etc.) and the campus IP allowlist can
  never be blocked.

Longer-term option (Phase 3): push the block to Cloudflare via a scoped API
token so blocked traffic never reaches the server. That needs the raw IP at
block time, so it requires either a short-lived encrypted IP store or reading
Cloudflare's own security events. Separate decision.

**2.5 "Suggested next step" line.**
Each incident type maps to the first runbook step, shown in the message, e.g.
for a search storm: "Suggested: limiter is holding (100 % refused). If it
continues > 1 h, consider Block client or Cloudflare Managed Challenge on
`/search` (I13)."

### Phase 3: optional, needs a decision to revisit D2

**3.1 Real in-chat buttons (callback buttons).**
`Acknowledge` and `Silence 1 h` work directly in Telegram without opening the
browser. Safe design, if approved:

- Webhook route `/api/telegram/webhook`, verified with Telegram's
  `X-Telegram-Bot-Api-Secret-Token` header.
- Only Telegram user IDs linked to an admin account (linking done once in
  the admin console with MFA) can press buttons; everyone else gets "not
  authorised".
- Only **reversible** actions in chat: acknowledge, silence. Block, resolve
  and anything else still go through the console.
- Every press is written to `admin_audit_log` with the linked admin.

**3.2 Bot commands** for linked admins: `/status` (live incidents),
`/top` (top routes in the last hour), `/digest` (on-demand digest).
Read-only.

**3.3 Cloudflare signal and push-blocking** (closes known gap 1 in
`SECURITY-MONITORING.md` §13).

**3.4 Email fallback** when the Telegram pipeline is degraded (known gap 6).

## 5. Order, effort, and how we will know it worked

| Phase | Items | Rough effort | Risk |
|---|---|---|---|
| 1 | 1.1 to 1.8 | 3 to 4 days | Low: no new endpoints |
| 2 | 2.1 to 2.5 | 4 to 5 days + Khmer review + group setup | Medium: new table, blocking path |
| 3 | 3.1 to 3.4 | 4 to 6 days | Medium/High: new inbound endpoint |

Each phase ships with tests in the existing suites
(`incident-policy.test.ts`, `detect.test.ts`, `format.test.ts`,
`incidents.integration.test.ts`), including a replay of the 2026-12-20
storm that must produce exactly **one** Sev 3 incident (or one Sev 2 if it
crosses the escalation bar), one edited message, and one recovery reply.

Success measures after 2 weeks:

- Telegram messages per real incident: from ~2 to 1.
- Sev 2+ pages for "blocked, no user impact" storms: down to 0.
- Median time from alert to acknowledge: tracked in the weekly digest.
- No privacy-gate redactions logged (would mean a new field leaked).

Docs to update with the code: `SECURITY-MONITORING.md` §§6, 9, 10, 13;
`ALERT-CATALOG.md` (new severities, digest); `RUNBOOKS.md` §I13 (Block client
step); `PRIVACY-DATA-INVENTORY.md` (country, UA family, blocks); `.env.example`.

## 6. Decisions (recommended answers, pending owner's OK)

| # | Question | Recommendation |
|---|---|---|
| 1 | Buttons | Link buttons to the admin page now. Revisit in-chat buttons (3.1) only after Phase 1 runs for a few weeks. |
| 2 | Country | Yes, opt-in via env var, documented in the privacy inventory. |
| 3 | Blocking | App-level hash block first; Cloudflare later, once an API token is configured. |
| 4 | Search storm severity | Yes, Sev 3 when ≥ 95 % refused and no user impact (live data: 1,379 of 1,380 refused). |
| 5 | Telegram topics | Yes. |

Original questions:

1. **Buttons:** Phase 1 link buttons only (recommended), or also plan for
   in-chat callback buttons (Phase 3.1, reverses decision D2)?
2. **Country:** may we store the 2-letter country code from Cloudflare in
   security events?
3. **Blocking:** start with the app-level hash block (recommended), or go
   straight to Cloudflare blocking (needs raw IPs at block time)?
4. **Severity:** agree that a fully-refused search storm with no user impact
   becomes Sev 3 (digest only)?
5. **Telegram group:** OK to convert the alert chat to a forum group with
   topics?
