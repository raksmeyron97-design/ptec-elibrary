// What a page view may say about its reader: a country and a kind of device
// (docs/CONTENT-METRICS.md, migration 0193). Pure, so the rules can be tested
// without a request.
//
// Both are deliberately coarse. The country is Cloudflare's two-letter code —
// never an address, a region or a city. The device is one of three words — the
// User-Agent it is read from is dropped here and never stored.
// `VIEW_AUDIENCE=off` stops recording both.

export const DEVICE_CLASSES = ["phone", "tablet", "computer"] as const;
export type DeviceClass = (typeof DEVICE_CLASSES)[number];

export type ViewAudience = { country: string | null; device: DeviceClass | null };

const NOTHING: ViewAudience = { country: null, device: null };

export function viewAudienceEnabled(env: Record<string, string | undefined> = process.env): boolean {
  return env.VIEW_AUDIENCE?.trim().toLowerCase() !== "off";
}

/** Cloudflare sends `XX` for "unknown" and `T1` for Tor. Neither is a place on
 *  a map, so neither is kept (the security log keeps them, for its own use). */
export function countryForLog(value: string | null | undefined): string | null {
  const code = (value ?? "").trim().toUpperCase();
  return /^[A-Z]{2}$/.test(code) && code !== "XX" ? code : null;
}

/** An iPad on its default "desktop site" setting says it is a Mac and is
 *  counted as a computer; nothing in the request tells them apart. */
export function deviceClass(userAgent: string | null | undefined): DeviceClass | null {
  const ua = (userAgent ?? "").toLowerCase();
  if (!ua) return null;
  if (/ipad|tablet|kindle|silk/.test(ua)) return "tablet";
  if (/iphone|ipod/.test(ua)) return "phone";
  if (ua.includes("android")) return ua.includes("mobile") ? "phone" : "tablet";
  if (/windows nt|macintosh|x11|cros/.test(ua)) return "computer";
  return ua.includes("mobile") ? "phone" : null;
}

export function viewAudience(
  headers: Pick<Headers, "get">,
  env: Record<string, string | undefined> = process.env,
): ViewAudience {
  if (!viewAudienceEnabled(env)) return NOTHING;
  return {
    country: countryForLog(headers.get("cf-ipcountry")),
    device: deviceClass(headers.get("user-agent")),
  };
}
