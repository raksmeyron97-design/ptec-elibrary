import { createHmac, randomUUID } from "node:crypto";
import type { Page } from "@playwright/test";

/**
 * Sign in as a throwaway administrator on the LOCAL stack.
 *
 * The admin panel needs a second factor, so a password alone is not enough: this
 * creates an account, enrols an authenticator for it, answers the challenge and
 * installs the resulting session cookie. Every check the panel makes is real.
 *
 * A new account each time, not the seeded admin: enrolling a factor changes the
 * account for every spec that signs in as it, in every parallel worker.
 *
 * Returns null, for `test.skip`, without a service key or on any host that is
 * not this machine. It must never be able to create an administrator anywhere
 * else.
 */
export async function signInThrowawayAdmin(page: Page): Promise<{ remove: () => Promise<void> } | null> {
  const url = process.env.NEXT_PUBLIC_SUPABASE_URL;
  const anon = process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY;
  const service = process.env.SUPABASE_SERVICE_ROLE_KEY;
  if (!url || !anon || !service) return null;
  if (!["127.0.0.1", "localhost"].includes(new URL(url).hostname)) return null;

  const call = async (path: string, init: { method?: string; key: string; token?: string; body?: unknown }) => {
    const res = await fetch(`${url}${path}`, {
      method: init.method ?? "POST",
      headers: {
        apikey: init.key,
        Authorization: `Bearer ${init.token ?? init.key}`,
        "Content-Type": "application/json",
      },
      body: init.body === undefined ? undefined : JSON.stringify(init.body),
    });
    if (!res.ok) throw new Error(`${path}: ${res.status} ${await res.text()}`);
    const text = await res.text();
    return text ? JSON.parse(text) : null;
  };

  const email = `e2e-admin-${randomUUID()}@ptec.local`;
  const password = randomUUID();
  const user = await call("/auth/v1/admin/users", { key: service, body: { email, password, email_confirm: true } });
  const remove = async () => {
    await call(`/auth/v1/admin/users/${user.id}`, { key: service, method: "DELETE" });
  };

  try {
    await call("/rest/v1/profiles?on_conflict=id", {
      key: service,
      body: { id: user.id, email, full_name: "Test Admin", role: "admin", is_super_admin: true },
    }).catch(() =>
      // A sign-up trigger may already have made the row.
      call(`/rest/v1/profiles?id=eq.${user.id}`, {
        key: service,
        method: "PATCH",
        body: { full_name: "Test Admin", role: "admin", is_super_admin: true },
      }),
    );

    const first = await call("/auth/v1/token?grant_type=password", { key: anon, body: { email, password } });
    const token = first.access_token as string;
    const factor = await call("/auth/v1/factors", { key: anon, token, body: { factor_type: "totp" } });
    const challenge = await call(`/auth/v1/factors/${factor.id}/challenge`, { key: anon, token, body: {} });
    const session = await call(`/auth/v1/factors/${factor.id}/verify`, {
      key: anon,
      token,
      body: { challenge_id: challenge.id, code: totp(factor.totp.secret) },
    });
    session.user ??= first.user;
    session.expires_at ??= Math.floor(Date.now() / 1000) + session.expires_in;

    // Same cookie shape as installSeededReaderSession (./auth.ts).
    const name = `sb-${new URL(url).hostname.split(".")[0]}-auth-token`;
    const value = `base64-${Buffer.from(JSON.stringify(session)).toString("base64url")}`;
    const parts = value.match(/.{1,3180}/g) ?? [];
    const origin = process.env.PLAYWRIGHT_BASE_URL ?? `http://localhost:${process.env.PORT || 3000}`;
    await page.context().addCookies(
      parts.map((part, i) => ({ name: parts.length > 1 ? `${name}.${i}` : name, value: part, url: origin })),
    );
    return { remove };
  } catch (error) {
    await remove();
    throw error;
  }
}

/** The six digits an authenticator app would show now (RFC 6238). */
function totp(secret: string): string {
  const alphabet = "ABCDEFGHIJKLMNOPQRSTUVWXYZ234567";
  const bits = [...secret.replace(/=+$/, "")].map((c) => alphabet.indexOf(c).toString(2).padStart(5, "0")).join("");
  const key = Buffer.from((bits.match(/.{8}/g) ?? []).map((byte) => parseInt(byte, 2)));
  const counter = Buffer.alloc(8);
  counter.writeBigUInt64BE(BigInt(Math.floor(Date.now() / 30_000)));
  const mac = createHmac("sha1", key).update(counter).digest();
  const offset = mac[mac.length - 1] & 15;
  return String((mac.readUInt32BE(offset) & 0x7fffffff) % 1_000_000).padStart(6, "0");
}
