"use server";

import { createClient } from "@/lib/supabase/server";
import { verifySignup } from "@/app/actions/auth";
import { createAdminNotification } from "@/lib/admin-notifications";
import { syncProviderProfile } from "@/lib/auth/sync-provider-profile";
import { rateLimit } from "@/lib/rate-limit";

const FRESH_MS = 5 * 60 * 1000;

/**
 * What /auth/callback does after an emailed link, for a reader who typed the
 * code instead. The browser already holds the session; this acts only on the
 * signed-in user and takes no input.
 */
export async function completeSignup(): Promise<{ ok: boolean }> {
  const verification = await verifySignup();
  if (!verification.success) return { ok: false };

  const supabase = await createClient();
  const { data: { user } } = await supabase.auth.getUser();
  if (!user) return { ok: true };

  await syncProviderProfile(supabase, user);

  // Counted from the confirmation, not from creation: a code may be typed up to
  // an hour later. Once per account, because any signed-in reader can call this.
  const confirmedAgo = user.email_confirmed_at
    ? Date.now() - new Date(user.email_confirmed_at).getTime()
    : Infinity;
  if (user.email && confirmedAgo < FRESH_MS) {
    const first = await rateLimit(`signup-complete:${user.id}`, 1, 60 * 60 * 1000);
    if (first.success) {
      await createAdminNotification("new_user", `New user registered: ${user.email}`, undefined, "/admin/users");
    }
  }
  return { ok: true };
}
