/**
 * Next.js instrumentation hook — runs once at server startup.
 *
 * Three jobs:
 *
 * 1. Validates that the environment variables each subsystem needs are present
 *    and logs a single clear warning per missing group. Warn-only by design:
 *    a missing optional group (e.g. Telegram) must not take the whole site
 *    down, and the truly critical ones fail loudly at first use anyway.
 *
 * 2. Installs the durable security-event sink. This is the ONLY place allowed
 *    to import `lib/security/sink.ts`, which is server-only — keeping the
 *    wiring inverted is what lets `lib/security-log.ts` stay free of
 *    `server-only` so it remains importable from the pure unit tests and from
 *    every layer that emits events. See docs/SECURITY-MONITORING.md.
 *
 * 3. Installs the abort-error memory fix before the first request
 *    (lib/polyfills/abort-stack.ts).
 */

import { resolveKohaConfig } from "@/lib/koha/config";
import { installAbortStackRelease } from "@/lib/polyfills/abort-stack";

const ENV_GROUPS: { group: string; critical: boolean; vars: string[] }[] = [
  {
    group: "Supabase (database + auth)",
    critical: true,
    vars: [
      "NEXT_PUBLIC_SUPABASE_URL",
      "NEXT_PUBLIC_SUPABASE_ANON_KEY",
      "SUPABASE_SERVICE_ROLE_KEY",
    ],
  },
  {
    group: "Zima Storage (file uploads/downloads)",
    critical: true,
    vars: ["ZIMA_API_URL", "ZIMA_API_KEY"],
  },
  {
    group: "Legacy R2 storage (old book/thesis records)",
    critical: false,
    vars: ["R2_ACCESS_KEY_ID", "R2_SECRET_ACCESS_KEY", "R2_ACCOUNT_ID", "R2_BUCKET_NAME"],
  },
  {
    // Gemini stays required even with AI_PROVIDER=ollama: it is the text
    // fallback, the embedding backend until the index is re-built, and the
    // only OCR/vision provider (docs/LOCAL_AI_OLLAMA_SETUP.md).
    group: "AI search & assistant",
    critical: false,
    vars: ["GEMINI_API_KEY"],
  },
  {
    group: "Contact form (Turnstile CAPTCHA + Gmail delivery)",
    critical: false,
    vars: ["TURNSTILE_SECRET_KEY", "SMTP_USER", "SMTP_PASS"],
  },
  {
    // These are ALERT credentials, not contact-form credentials — the contact
    // form has delivered by Gmail since lib/gmail.ts landed. Missing them
    // means security incidents open silently: the dashboard still works, but
    // nobody is paged. See docs/SECURITY-MONITORING.md §Delivery.
    group: "Security alerting (Telegram)",
    critical: false,
    vars: ["TELEGRAM_BOT_TOKEN", "TELEGRAM_CHAT_ID"],
  },
  {
    group: "Web push notifications",
    critical: false,
    vars: ["NEXT_PUBLIC_VAPID_PUBLIC_KEY", "VAPID_PRIVATE_KEY"],
  },
  {
    group: "Cron cleanup",
    critical: false,
    vars: ["CRON_SECRET"],
  },
];

export async function register() {
  // Only meaningful in the Node.js server runtime.
  if (process.env.NEXT_RUNTIME && process.env.NEXT_RUNTIME !== "nodejs") return;

  installAbortStackRelease();

  // Durable security events.
  //
  // The `=== "nodejs"` comparison is LOAD-BEARING AT BUILD TIME, not just at
  // runtime. Next compiles this file once per runtime and inlines
  // NEXT_RUNTIME as a literal, so in the Edge compilation this reads
  // `if ("edge" === "nodejs")` and webpack drops the import entirely.
  //
  // The early return above is NOT enough on its own: webpack still walks a
  // dynamic import that merely sits after an unreachable return, and follows
  // lib/security/sink.ts → lib/search/analytics.ts → node:crypto, which the
  // Edge target cannot resolve. That failed the production build with
  // "UnhandledSchemeError: Reading from node:crypto" — and only on a COLD
  // webpack cache, which is why it reached CI rather than a local build.
  //
  // Dynamic rather than static so the server-only module never enters this
  // file's module graph, and so a failure degrades to "console logging only"
  // instead of blocking server startup.
  if (process.env.NEXT_RUNTIME === "nodejs") {
    try {
      const [{ registerSecuritySink }, { securitySink }] = await Promise.all([
        import("@/lib/security-log"),
        import("@/lib/security/sink"),
      ]);
      registerSecuritySink(securitySink);
    } catch (e) {
      console.error(
        "[instrumentation] security event sink not installed — events will be logged to stdout only:",
        e instanceof Error ? e.message : e,
      );
    }
  }

  for (const { group, critical, vars } of ENV_GROUPS) {
    const missing = vars.filter((v) => !process.env[v]);
    if (missing.length === 0) continue;
    const level = critical ? "error" : "warn";
    console[level](
      `[env-check] ${critical ? "CRITICAL: " : ""}${group} is missing: ${missing.join(", ")} — related features will fail.`,
    );
  }

  // Koha is optional and OFF by default, so it is not an ENV_GROUP — that
  // would warn on every deployment that never asked for it. Speak only when
  // someone switched it on and the configuration cannot work. Names
  // variables, never values. The config module is pure (no node: imports), so
  // it is safe in the Edge compilation of this file as well.
  const koha = resolveKohaConfig(process.env);
  for (const w of koha.warnings) console.warn(`[env-check] Koha integration: ${w}`);
  if (koha.mode !== "off" && koha.problems.length > 0) {
    console.warn(`[env-check] Koha integration (${koha.mode}) is not configured: ${koha.problems.join(" ")} — Koha calls will be refused.`);
  }
}
