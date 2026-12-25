import type { AnySectionDoc, SettingSection } from "@/lib/system-settings/types";

/**
 * What the validators and the server actions say, as message keys.
 *
 * They answer in English, for logs and other callers. The admin reads the
 * sentence in their own language: `texts.test.ts` fails when one is added
 * there and not here.
 */
const SAYINGS: [string | RegExp, string][] = [
  ["This field is required.", "required"],
  [/^Must be \d+ characters or fewer\.$/, "tooLong"],
  [/^Enter a valid Cambodian phone number/, "phone"],
  ["Enter a valid email address.", "email"],
  [/^Use a 2-letter country code/, "country"],
  ["Enter a valid postal code.", "postal"],
  [/^Use 24-hour HH:MM time/, "time"],
  ["Closing time must be after opening time.", "closeAfterOpen"],
  ["Opening intervals must not overlap.", "overlap"],
  ["At least one day must have opening hours.", "noOpenDay"],
  [/^Too many closure entries/, "tooManyClosures"],
  [/^Use a valid date/, "date"],
  ["End date must not be before the start date.", "dateOrder"],
  ["Enter a valid https:// URL.", "url"],
  [/^Must be a https:\/\/www\.google\.com\/maps\/embed/, "mapEmbed"],
  [/^The template must contain/, "template"],
  [/^Paste only the content value/, "token"],
  [/^(Missing|Invalid) |^Must be (on or off|text)/, "broken"],
  ["Unknown section.", "broken"],

  ["You are not authorized to manage system settings.", "forbidden"],
  ["Something went wrong. Please try again.", "failed"],
  [/^Settings storage is not ready/, "notReady"],
  ["Unknown settings section.", "broken"],
  ["Please fix the highlighted fields.", "fixFields"],
  ["The draft has validation problems.", "fixFields"],
  ["This section has not been initialized yet.", "notReady"],
  ["There is no draft to publish.", "noDraft"],
  [/^Someone else published this section/, "conflict"],
  ["The section changed while rolling back. Reload and try again.", "conflict"],
  [/^The draft is identical to the published version/, "noChange"],
  [/^Version .+ was not found\.$/, "noVersion"],
  [/^Version .+ is already the published version\.$/, "alreadyLive"],
  [/^That version no longer matches/, "oldFormat"],
  [/^The new version is saved and live in the database/, "cache"],
];

export function sayingKey(message: string): string | null {
  return SAYINGS.find(([said]) => (typeof said === "string" ? said === message : said.test(message)))?.[1] ?? null;
}

/** Every field an admin can change, by its path in the document. */
const FIELDS: Record<string, { key: string; lang?: "en" | "km" }> = {
  "name.en": { key: "name", lang: "en" },
  "name.km": { key: "name", lang: "km" },
  "name.short": { key: "short" },
  "libraryName.en": { key: "libraryName", lang: "en" },
  "libraryName.km": { key: "libraryName", lang: "km" },
  phone: { key: "phone" },
  phoneLibrary: { key: "phoneLibrary" },
  email: { key: "email" },
  emailInternational: { key: "emailInternational" },
  "address.en": { key: "address", lang: "en" },
  "address.km": { key: "address", lang: "km" },
  "address.streetAddress": { key: "street" },
  "address.city": { key: "city" },
  "address.country": { key: "country" },
  "address.postalCode": { key: "postalCode" },
  website: { key: "website" },
  facebook: { key: "facebook" },
  messenger: { key: "messenger" },
  youtube: { key: "youtube" },
  telegram: { key: "telegram" },
  mapPlace: { key: "mapPlace" },
  mapEmbed: { key: "mapEmbed" },
  siteTitle: { key: "siteTitle" },
  titleTemplate: { key: "titleTemplate" },
  siteName: { key: "siteName" },
  "siteDescription.en": { key: "siteDescription", lang: "en" },
  "siteDescription.km": { key: "siteDescription", lang: "km" },
  indexingEnabled: { key: "indexing" },
  "verification.google": { key: "google" },
  "verification.bing": { key: "bing" },
};

/** The thing an admin changed, from the paths a document comparison gives:
 *  `weekly.1.0.open` and `weekly.1.0.close` are both "Monday". */
export function changedThings(paths: string[]): string[] {
  const things = paths.map((path) => {
    if (path.startsWith("weekly.")) return path.split(".").slice(0, 2).join(".");
    return path.startsWith("closures") ? "closures" : path;
  });
  return [...new Set(things)];
}

type T = (key: never, values?: never) => string;

export function thingName(thing: string, t: T, day: (index: number) => string): string {
  if (thing.startsWith("weekly.")) return day(Number(thing.split(".")[1]));
  if (thing === "closures") return t("fields.closures" as never);
  const field = FIELDS[thing];
  if (!field) return thing;
  const name = t(`fields.${field.key}` as never);
  return field.lang ? `${name} (${t(`lang.${field.lang}` as never)})` : name;
}

/** What a changed thing says in one of the two documents; "" when empty. */
export function thingValue(doc: AnySectionDoc, thing: string, words: { on: string; off: string; closed: string }): string {
  let value: unknown = doc;
  for (const key of thing.split(".")) value = (value as Record<string, unknown> | undefined)?.[key];
  if (thing.startsWith("weekly.")) {
    const hours = (value ?? []) as { open: string; close: string }[];
    return hours.length ? hours.map((h) => `${h.open}–${h.close}`).join(", ") : words.closed;
  }
  if (thing === "closures") {
    return ((value ?? []) as { from: string; to: string }[]).map((c) => (c.from === c.to ? c.from : `${c.from}–${c.to}`)).join(", ");
  }
  if (typeof value === "boolean") return value ? words.on : words.off;
  return typeof value === "string" ? value : "";
}

export type HealthItem = { section: SettingSection; key: string };
