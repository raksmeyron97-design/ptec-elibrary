import { BlockList, isIP } from "node:net";
import { blockAllowlist } from "@/lib/security/config";

/**
 * Addresses a block never applies to (`SECURITY_BLOCK_ALLOWLIST`, IP or CIDR).
 *
 * Compared against the raw address BEFORE it is hashed, because a hash cannot
 * be matched to a range. The list lives in the environment only: nothing here
 * stores, logs or returns an entry, so a mistyped one is reported as a count.
 */

let cached: { key: string; list: BlockList; invalid: number } | null = null;

/** `::ffff:203.0.113.9` and `203.0.113.9` are the same client. */
function normalize(ip: string): string {
  const value = ip.trim().toLowerCase();
  const mapped = value.startsWith("::ffff:") ? value.slice(7) : value;
  return isIP(mapped) === 4 ? mapped : value;
}

function build(entries: string[]): { list: BlockList; invalid: number } {
  const list = new BlockList();
  let invalid = 0;
  for (const entry of entries) {
    const [rawAddress, rawPrefix, ...rest] = entry.split("/");
    const address = normalize(rawAddress);
    const version = isIP(address);
    const family = version === 6 ? "ipv6" : "ipv4";
    const max = version === 6 ? 128 : 32;
    if (!version || rest.length) {
      invalid++;
    } else if (rawPrefix === undefined) {
      list.addAddress(address, family);
    } else if (/^\d{1,3}$/.test(rawPrefix) && Number(rawPrefix) <= max) {
      list.addSubnet(address, Number(rawPrefix), family);
    } else {
      invalid++;
    }
  }
  return { list, invalid };
}

export function isBlockAllowlisted(ip: string): boolean {
  const entries = blockAllowlist();
  if (!entries.length) return false;
  const key = entries.join(",");
  if (cached?.key !== key) {
    cached = { key, ...build(entries) };
    if (cached.invalid) {
      console.error(
        `[security-blocks] SECURITY_BLOCK_ALLOWLIST: ${cached.invalid} of ${entries.length} entries are not an IP or CIDR and are ignored`,
      );
    }
  }
  const address = normalize(ip);
  const version = isIP(address);
  return version !== 0 && cached.list.check(address, version === 6 ? "ipv6" : "ipv4");
}
