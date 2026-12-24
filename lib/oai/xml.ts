// lib/oai/xml.ts
// Pure, browser-safe XML/OAI-PMH building blocks — no DB, no server-only
// imports, so this half of the OAI implementation is unit-testable without
// Supabase (mirrors the lib/seo/citation.ts split: pure builders separate
// from the server-only fetch layer in lib/oai/records.ts).

import { SITE_URL } from "@/lib/seo/site";

export const OAI_METADATA_PREFIX = "oai_dc";
export const OAI_PAGE_SIZE = 50;

export type OaiSetSpec = "book" | "thesis" | "publication";

export const OAI_SETS: { setSpec: OaiSetSpec; setName: string }[] = [
  { setSpec: "book", setName: "E-Books" },
  { setSpec: "thesis", setName: "Theses & Research Reports" },
  { setSpec: "publication", setName: "Journal Publications" },
];

/** One harvestable item, already normalised from whichever table it came from. */
export interface OaiRecord {
  setSpec: OaiSetSpec;
  /** slug (or, if a table has no slug, a stable id) — the OAI identifier's local part. */
  localId: string;
  /** Full ISO-8601 UTC timestamp (seconds granularity) — drives header/datestamp and from/until. */
  datestamp: string;
  title: string;
  creators: string[];
  /** YYYY-MM-DD, or null when no usable date exists. */
  date: string | null;
  subjects: string[];
  description: string | null;
  identifierUrl: string;
  languages: string[];
  type: string;

  // Journal articles only (lib/oai/article.ts). Books and theses leave these out.
  titleKm?: string | null;
  descriptionKm?: string | null;
  /** Absent: the library's own institution. Null: unknown, and not stated. */
  publisher?: string | null;
  /** Further identifiers, such as the DOI. */
  identifiers?: string[];
  /** The issue and pages, and the journal's ISSNs. */
  sources?: string[];
  rights?: string[];
}

export const OAI_ERROR_CODES = [
  "badArgument",
  "badResumptionToken",
  "badVerb",
  "cannotDisseminateFormat",
  "idDoesNotExist",
  "noRecordsMatch",
  "noSetHierarchy",
] as const;

export type OaiErrorCode = (typeof OAI_ERROR_CODES)[number];

export class OaiError extends Error {
  code: OaiErrorCode;
  constructor(code: OaiErrorCode, message: string) {
    super(message);
    this.code = code;
  }
}

// ── Escaping ─────────────────────────────────────────────────────────────

/** XML 1.0 forbids these control characters even when escaped as numeric refs. */
function stripInvalidXmlChars(value: string): string {
  return value.replace(/[\u0000-\u0008\u000B\u000C\u000E-\u001F]/g, "");
}

export function escapeXml(value: string): string {
  return stripInvalidXmlChars(value)
    .replace(/&/g, "&amp;")
    .replace(/</g, "&lt;")
    .replace(/>/g, "&gt;")
    .replace(/"/g, "&quot;")
    .replace(/'/g, "&apos;");
}

function tag(name: string, value: string): string {
  return `<${name}>${escapeXml(value)}</${name}>`;
}

/** The Khmer version of an element, marked so a reader can tell the two apart. */
function khmerTag(name: string, value: string): string {
  return `<${name} xml:lang="km">${escapeXml(value)}</${name}>`;
}

// ── Date helpers ─────────────────────────────────────────────────────────

/** ISO-8601 UTC, seconds granularity, e.g. "2026-07-09T12:34:56Z". */
export function toOaiDatestamp(d: Date): string {
  return d.toISOString().replace(/\.\d{3}Z$/, "Z");
}

export function nowOaiDatestamp(): string {
  return toOaiDatestamp(new Date());
}

/** Dublin Core dc:date — plain YYYY-MM-DD, or null for unparseable/missing input. */
export function toDcDate(raw: string | null | undefined): string | null {
  if (!raw) return null;
  const d = new Date(raw);
  if (isNaN(d.getTime())) return null;
  return d.toISOString().slice(0, 10);
}

const OAI_DATE_ONLY = /^\d{4}-\d{2}-\d{2}$/;
const OAI_DATE_TIME = /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}Z$/;

/**
 * Parses an OAI-PMH `from`/`until` argument. Accepts either granularity the
 * spec allows (date-only or full UTC datetime); date-only values are widened
 * to the start/end of that UTC day so range comparisons stay inclusive.
 * Returns null for anything that doesn't match either form or doesn't parse.
 */
export function parseOaiDateArg(raw: string, boundary: "start" | "end"): Date | null {
  let iso: string;
  if (OAI_DATE_TIME.test(raw)) {
    iso = raw;
  } else if (OAI_DATE_ONLY.test(raw)) {
    iso = boundary === "start" ? `${raw}T00:00:00Z` : `${raw}T23:59:59Z`;
  } else {
    return null;
  }
  const d = new Date(iso);
  return isNaN(d.getTime()) ? null : d;
}

/** True if a value matched the finer (datetime) granularity, for the from/until "same granularity" rule. */
export function isOaiDateTimeGranularity(raw: string): boolean {
  return OAI_DATE_TIME.test(raw);
}

// ── Language normalisation ──────────────────────────────────────────────

/** Best-effort free text → dc:language values. Unrecognised input passes through unchanged. */
export function normalizeDcLanguages(raw: string | null | undefined): string[] {
  if (!raw) return [];
  const trimmed = raw.trim();
  if (!trimmed) return [];
  const lower = trimmed.toLowerCase();
  if (lower === "km_en" || lower === "en_km") return ["km", "en"];
  if (lower === "en" || lower === "english") return ["en"];
  if (lower === "km" || lower === "khmer") return ["km"];
  return [trimmed];
}

// ── OAI identifiers ──────────────────────────────────────────────────────

export function oaiDomain(): string {
  const root = process.env.NEXT_PUBLIC_ROOT_DOMAIN?.trim();
  if (root) return root;
  try {
    return new URL(SITE_URL).hostname;
  } catch {
    return "library.ptec.edu.kh";
  }
}

export function buildOaiIdentifier(setSpec: OaiSetSpec, localId: string): string {
  return `oai:${oaiDomain()}:${setSpec}/${localId}`;
}

export function parseOaiIdentifier(identifier: string): { setSpec: OaiSetSpec; localId: string } | null {
  const prefix = `oai:${oaiDomain()}:`;
  if (!identifier.startsWith(prefix)) return null;
  const rest = identifier.slice(prefix.length);
  const slashIdx = rest.indexOf("/");
  if (slashIdx <= 0 || slashIdx === rest.length - 1) return null;
  const setSpec = rest.slice(0, slashIdx);
  const localId = rest.slice(slashIdx + 1);
  if (setSpec !== "book" && setSpec !== "thesis" && setSpec !== "publication") return null;
  return { setSpec, localId };
}

// ── Resumption tokens ────────────────────────────────────────────────────

export interface ResumptionState {
  verb: "ListIdentifiers" | "ListRecords";
  metadataPrefix: string;
  from?: string;
  until?: string;
  set?: OaiSetSpec;
  offset: number;
}

export function encodeResumptionToken(state: ResumptionState): string {
  return Buffer.from(JSON.stringify(state), "utf8").toString("base64url");
}

export function decodeResumptionToken(token: string): ResumptionState | null {
  try {
    const json = Buffer.from(token, "base64url").toString("utf8");
    const parsed = JSON.parse(json) as Partial<ResumptionState>;
    if (parsed.verb !== "ListIdentifiers" && parsed.verb !== "ListRecords") return null;
    if (typeof parsed.metadataPrefix !== "string" || !parsed.metadataPrefix) return null;
    if (typeof parsed.offset !== "number" || !Number.isFinite(parsed.offset) || parsed.offset < 0) return null;
    if (parsed.from !== undefined && typeof parsed.from !== "string") return null;
    if (parsed.until !== undefined && typeof parsed.until !== "string") return null;
    if (parsed.set !== undefined && parsed.set !== "book" && parsed.set !== "thesis" && parsed.set !== "publication") {
      return null;
    }
    return {
      verb: parsed.verb,
      metadataPrefix: parsed.metadataPrefix,
      from: parsed.from,
      until: parsed.until,
      set: parsed.set,
      offset: parsed.offset,
    };
  } catch {
    return null;
  }
}

// ── Dublin Core (oai_dc) metadata ────────────────────────────────────────

/** `publisherName` is the default for a record that names no publisher of its
 *  own (books, theses). It MUST come from the published system settings —
 *  resolve it with `(await getOrgIdentity()).institutionName` in the route. It
 *  is a required argument on purpose: a default here would be a second source
 *  of truth that publishing could never reach. */
export function buildDcMetadata(record: OaiRecord, publisherName: string): string {
  const parts: string[] = [];
  parts.push(
    '<oai_dc:dc xmlns:oai_dc="http://www.openarchives.org/OAI/2.0/oai_dc/" ' +
      'xmlns:dc="http://purl.org/dc/elements/1.1/" ' +
      'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
      'xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/oai_dc/ http://www.openarchives.org/OAI/2.0/oai_dc.xsd">',
  );
  parts.push(tag("dc:title", record.title));
  if (record.titleKm) parts.push(khmerTag("dc:title", record.titleKm));
  for (const creator of record.creators) parts.push(tag("dc:creator", creator));
  const publisher = record.publisher === undefined ? publisherName : record.publisher;
  if (publisher) parts.push(tag("dc:publisher", publisher));
  for (const subject of record.subjects) parts.push(tag("dc:subject", subject));
  if (record.description) parts.push(tag("dc:description", record.description));
  if (record.descriptionKm) parts.push(khmerTag("dc:description", record.descriptionKm));
  if (record.date) parts.push(tag("dc:date", record.date));
  parts.push(tag("dc:type", record.type));
  parts.push(tag("dc:identifier", record.identifierUrl));
  for (const identifier of record.identifiers ?? []) parts.push(tag("dc:identifier", identifier));
  for (const source of record.sources ?? []) parts.push(tag("dc:source", source));
  for (const language of record.languages) parts.push(tag("dc:language", language));
  for (const right of record.rights ?? []) parts.push(tag("dc:rights", right));
  parts.push("</oai_dc:dc>");
  return parts.join("");
}

export function buildHeader(record: OaiRecord): string {
  return (
    "<header>" +
    tag("identifier", buildOaiIdentifier(record.setSpec, record.localId)) +
    tag("datestamp", record.datestamp) +
    tag("setSpec", record.setSpec) +
    "</header>"
  );
}

export function buildRecordXml(record: OaiRecord, publisherName: string): string {
  return `<record>${buildHeader(record)}<metadata>${buildDcMetadata(record, publisherName)}</metadata></record>`;
}

// ── Envelope ─────────────────────────────────────────────────────────────

// A key safe to emit, unescaped, as an XML attribute NAME. Every real
// OAI-PMH argument name (identifier, metadataPrefix, from, until, set,
// resumptionToken) matches this trivially. `escapeXml` can't be applied to
// `key` the way it is to `value`: escaping is for text CONTENT, and `key`
// sits outside any quotes in `<request ${key}="...">` — an attribute name
// isn't valid XML just because its special characters were entity-encoded.
const SAFE_ATTR_NAME = /^[A-Za-z_][A-Za-z0-9_-]*$/;

export function buildRequestTag(baseUrl: string, verb: string | null, params: Record<string, string>): string {
  let attrs = "";
  if (verb) attrs += ` verb="${escapeXml(verb)}"`;
  for (const [key, value] of Object.entries(params)) {
    if (key === "verb") continue;
    // `params` reaches here from the raw query string, including on the
    // badArgument error path — where `key` is, by definition, whatever
    // caused validation to fail. Drop anything that isn't already a safe
    // bare identifier rather than echo it back into the tag.
    if (!SAFE_ATTR_NAME.test(key)) continue;
    attrs += ` ${key}="${escapeXml(value)}"`;
  }
  return `<request${attrs}>${escapeXml(baseUrl)}</request>`;
}

/**
 * A count on its way into an XML attribute. Both attributes of
 * `<resumptionToken>` are integers by contract — and unlike the element's
 * text, neither goes through `escapeXml`, because a number has nothing to
 * escape. That holds only while the value really is one: `cursor` traces back
 * to a harvester's own resumptionToken, whose offset is checked in
 * `decodeResumptionToken` a module away. So the tag FORMATS the number rather
 * than interpolating what it was handed, and an out-of-contract value becomes
 * `0` instead of whatever it was.
 */
function countAttr(value: number): string {
  const n = Math.trunc(value);
  return Number.isSafeInteger(n) && n >= 0 ? String(n) : "0";
}

export function buildResumptionTokenTag(token: string, cursor: number, completeListSize: number): string {
  return `<resumptionToken cursor="${countAttr(cursor)}" completeListSize="${countAttr(completeListSize)}">${escapeXml(token)}</resumptionToken>`;
}

export function buildOaiPmhXml(requestTag: string, body: string): string {
  return (
    '<?xml version="1.0" encoding="UTF-8"?>\n' +
    '<OAI-PMH xmlns="http://www.openarchives.org/OAI/2.0/" ' +
    'xmlns:xsi="http://www.w3.org/2001/XMLSchema-instance" ' +
    'xsi:schemaLocation="http://www.openarchives.org/OAI/2.0/ http://www.openarchives.org/OAI/2.0/OAI-PMH.xsd">\n' +
    `<responseDate>${nowOaiDatestamp()}</responseDate>\n` +
    `${requestTag}\n` +
    `${body}\n` +
    "</OAI-PMH>"
  );
}

export function buildErrorXml(baseUrl: string, verb: string | null, params: Record<string, string>, errors: OaiError[]): string {
  // Per the OAI-PMH spec, the <request> tag must not carry a verb attribute
  // when the verb itself was missing/illegal (badVerb), nor any of the other
  // arguments once we can't vouch for which ones were "legitimate".
  const verbWasBad = errors.some((e) => e.code === "badVerb");
  const requestTag = verbWasBad
    ? `<request>${escapeXml(baseUrl)}</request>`
    : buildRequestTag(baseUrl, verb, params);
  const body = errors.map((e) => `<error code="${escapeXml(e.code)}">${escapeXml(e.message)}</error>`).join("");
  return buildOaiPmhXml(requestTag, body);
}
