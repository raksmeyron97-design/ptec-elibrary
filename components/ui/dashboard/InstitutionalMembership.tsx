"use client";
// components/ui/dashboard/InstitutionalMembership.tsx
// The reader's own PTEC membership (Institutional Book Access, Phase 2):
// whether their account is a verified PTEC Workspace identity, and where a
// membership request stands. Loaded after the page from
// /api/me/institutional-membership, like the Library loans panel. A failed
// read says so — it never offers a request it could not check.
//
// Nothing here decides anything. The standing comes from the server, which
// read the identity from GoTrue and the row through the service role; the
// only thing this component sends is the membership TYPE the reader asks for.
import { useCallback, useEffect, useMemo, useState, useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
import { BadgeCheck } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { Badge } from "@/components/ui/core/Badge";
import { CARD, CardHeader } from "@/components/ui/dashboard/primitives";
import { createClient } from "@/lib/supabase/client";
import { authRedirect } from "@/lib/auth/redirect-url";
import { requestInstitutionalMembership } from "@/app/actions/institutional-membership";
import { MEMBERSHIP_TYPES, WORKSPACE_DOMAINS, type MembershipType } from "@/lib/institutional/policy";
import type { MyMembership, RequestResult } from "@/lib/institutional/view";

type Data = MyMembership | "loading";

const BUTTON =
  "focus-field inline-flex min-h-10 items-center justify-center rounded-xl bg-brand px-4 text-[13px] font-semibold text-brand-contrast transition-colors hover:bg-brand-hover disabled:cursor-wait disabled:opacity-60 sm:min-h-9";
const BODY = "border-t border-divider px-5 py-4 text-[13px] leading-relaxed";

const TYPE_KEY: Record<MembershipType, string> = {
  student: "membershipTypeStudent",
  staff: "membershipTypeStaff",
  other: "membershipTypeOther",
};

export default function InstitutionalMembership() {
  const t = useTranslations("dashboard");
  const locale = useLocale();
  const [data, setData] = useState<Data>("loading");
  const [choice, setChoice] = useState<MembershipType | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [sending, startTransition] = useTransition();
  const [redirecting, setRedirecting] = useState(false);

  const load = useCallback(() => {
    let live = true;
    fetch("/api/me/institutional-membership", { cache: "no-store" })
      .then((r) => (r.ok ? r.json() : { state: "unavailable" }))
      .then((d: MyMembership) => { if (live) setData(d); })
      .catch(() => { if (live) setData({ state: "unavailable" }); });
    return () => { live = false; };
  }, []);
  useEffect(load, [load]);

  const dateFmt = useMemo(
    () => new Intl.DateTimeFormat(locale === "km" ? "km-KH" : "en-GB", { year: "numeric", month: "short", day: "numeric", timeZone: "Asia/Phnom_Penh" }),
    [locale],
  );
  const day = (iso: string) => dateFmt.format(new Date(iso));
  const typeLabel = (type: MembershipType) => t(TYPE_KEY[type]);

  /**
   * Sign in with Google, nudging the account chooser towards the PTEC domain.
   * `hd` here is only a HINT to Google's chooser — it proves nothing, and the
   * server reads the verified claim GoTrue stored instead. If the reader is
   * signed in with another account, this signs them in as the PTEC one.
   */
  const signInWithPtec = async () => {
    setRedirecting(true);
    const back = locale === "km" ? "/km/dashboard" : "/dashboard";
    const { error } = await createClient().auth.signInWithOAuth({
      provider: "google",
      options: {
        redirectTo: authRedirect(`/auth/callback?callbackUrl=${encodeURIComponent(back)}`),
        queryParams: { hd: WORKSPACE_DOMAINS[0], prompt: "select_account" },
      },
    });
    if (error) setRedirecting(false);
  };

  const submit = () => {
    if (!choice) return;
    setNotice(null);
    startTransition(async () => {
      let res: RequestResult;
      try {
        res = await requestInstitutionalMembership(choice);
      } catch {
        res = { result: "unavailable" };
      }
      if ("membership" in res) setData(res.membership);
      if (res.result === "identity_in_use") setNotice(t("membershipIdentityInUse"));
      else if (res.result === "rate_limited") setNotice(t("membershipRateLimited"));
      else if (res.result === "unavailable" || res.result === "off") setNotice(t("membershipRequestFailed"));
    });
  };

  const signInButton = (
    <div className="mt-3 flex flex-wrap items-center gap-x-3 gap-y-1.5">
      <button type="button" onClick={signInWithPtec} disabled={redirecting} className={BUTTON}>
        {t("membershipSignInButton")}
      </button>
      <span className="text-[12px] text-text-muted">{t("membershipSwitchNote")}</span>
    </div>
  );
  const contact = (
    <Link href="/contact" className="mt-2 inline-block text-[12.5px] font-semibold text-brand underline-offset-4 hover:underline">
      {t("membershipContact")}
    </Link>
  );

  const body = () => {
    if (data === "loading") return <p className={`${BODY} text-text-muted`}>{t("membershipLoading")}</p>;
    if (data.state !== "ok") return <p role="status" className={`${BODY} text-warning-text`}>{t("membershipUnavailable")}</p>;
    const s = data.standing;
    switch (s.kind) {
      case "not_workspace":
        return (
          <div className={BODY}>
            <p className="text-text-body">{t("membershipNotWorkspaceDesc", { domain: WORKSPACE_DOMAINS[0] })}</p>
            {signInButton}
          </div>
        );
      case "google_sign_in_required":
        return (
          <div className={BODY}>
            <p className="text-text-body">{t("membershipSignInAgainDesc")}</p>
            {signInButton}
          </div>
        );
      case "can_request":
        return (
          <div className={BODY}>
            <p className="text-text-body">{t("membershipCanRequestDesc", { email: data.workspaceEmail ?? "" })}</p>
            <fieldset className="mt-3">
              <legend className="text-[12.5px] font-semibold text-text-heading">{t("membershipTypeLegend")}</legend>
              <div className="mt-2 flex flex-wrap gap-2">
                {MEMBERSHIP_TYPES.map((type) => (
                  <label
                    key={type}
                    className="focus-shell inline-flex min-h-10 cursor-pointer items-center gap-2 rounded-xl border border-divider bg-bg-surface px-3 text-[13px] text-text-body has-[:checked]:border-brand has-[:checked]:text-brand sm:min-h-9"
                  >
                    <input
                      type="radio"
                      name="membership-type"
                      value={type}
                      checked={choice === type}
                      onChange={() => setChoice(type)}
                      className="accent-[var(--ptec-brand)]"
                    />
                    {typeLabel(type)}
                  </label>
                ))}
              </div>
            </fieldset>
            <div className="mt-3">
              <button type="button" onClick={submit} disabled={!choice || sending} className={BUTTON}>
                {sending ? t("membershipRequesting") : t("membershipRequestButton")}
              </button>
            </div>
            {notice && <p role="status" className="mt-2 text-[12.5px] text-warning-text">{notice}</p>}
          </div>
        );
      case "pending":
        return (
          <div className={BODY}>
            <p className="font-semibold text-text-heading">{t("membershipPendingTitle")}</p>
            <p className="mt-1 text-text-body">{t("membershipPendingDesc", { date: day(s.requestedAt) })}</p>
            {s.requestedType && <p className="mt-1 text-[12.5px] text-text-muted">{t("membershipPendingAs", { type: typeLabel(s.requestedType) })}</p>}
          </div>
        );
      case "active":
        return (
          <div className={`${BODY} flex flex-wrap items-center gap-2`}>
            <Badge variant="success">{t("membershipActive")}</Badge>
            <span className="text-text-body">{typeLabel(s.type)}</span>
            <span className="text-text-muted">·</span>
            <span className="text-text-muted">{s.validUntil ? t("membershipValidUntil", { date: day(s.validUntil) }) : t("membershipNoEndDate")}</span>
          </div>
        );
      case "expired":
        return <p className={`${BODY} text-text-body`}>{t("membershipExpiredDesc", { date: day(s.validUntil) })}</p>;
      case "reverify":
        return (
          <div className={BODY}>
            <p className="text-text-body">{t("membershipReverifyDesc")}</p>
            {signInButton}
          </div>
        );
      case "suspended":
        return <div className={BODY}><p className="text-text-body">{t("membershipSuspendedDesc")}</p>{contact}</div>;
      case "rejected":
        return <div className={BODY}><p className="text-text-body">{t("membershipRejectedDesc")}</p>{contact}</div>;
      case "identity_mismatch":
        return <div className={BODY}><p className="text-text-body">{t("membershipMismatchDesc")}</p>{contact}</div>;
      default:
        return <div className={BODY}><p className="text-text-body">{t("membershipUnknownDesc")}</p>{contact}</div>;
    }
  };

  return (
    <section aria-labelledby="institutional-membership-heading" aria-busy={data === "loading"} className={CARD}>
      <CardHeader id="institutional-membership-heading" title={t("membershipTitle")} icon={BadgeCheck} meta={t("membershipMeta")} />
      {body()}
    </section>
  );
}
