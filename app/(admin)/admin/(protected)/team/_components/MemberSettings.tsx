"use client";

import { useMemo, useState } from "react";
import { useTranslations } from "next-intl";
import { Search } from "lucide-react";
import { DateText } from "@/components/admin/users/parts";
import { BTN_DANGER, Field, FormSection, Switch } from "@/components/admin/kit/form";
import type { ProfileOption, TeamMemberRow } from "../actions";
import type { FieldErrors, FormState, SetField } from "./member-form";

/* The last three tabs of the member form: what is private, the linked account,
   and whether readers see the person at all. */

type Props = { form: FormState; set: SetField; busy: boolean };

export function ContactPanel({ form, set, busy, account }: Props & { account: ProfileOption | null }) {
  const t = useTranslations("adminTeam.form");
  return (
    <>
      <FormSection title={t("phone")} description={t("contactHint")}>
        <Field label={t("phoneNumber")} hint={t("phoneHint")} htmlFor="field-phone">
          {(p) => <input {...p} type="tel" value={form.phone} onChange={(e) => set("phone", e.target.value)} disabled={busy} />}
        </Field>
        <Switch
          checked={form.show_phone_publicly}
          onChange={(v) => set("show_phone_publicly", v)}
          disabled={busy || !form.phone}
          label={t("showPhone")}
          description={form.phone ? undefined : t("phoneFirst")}
          onDescription={<div className="af-note af-note--wait">{t("phoneWarning")}</div>}
          offDescription={form.phone ? t("phonePrivate") : undefined}
        />
      </FormSection>
      <FormSection title={t("email")}>
        <Switch
          checked={form.show_email_publicly}
          onChange={(v) => set("show_email_publicly", v)}
          disabled={busy || !account}
          label={t("showEmail")}
          description={account ? undefined : t("accountFirst")}
          onDescription={account ? t("emailPublic", { email: account.email }) : undefined}
          offDescription={account ? t("emailPrivate") : undefined}
        />
      </FormSection>
    </>
  );
}

const MAX_RESULTS = 8;

export function AccountPanel({
  form,
  set,
  busy,
  account,
  profiles,
}: Props & { account: ProfileOption | null; profiles: ProfileOption[] }) {
  const t = useTranslations("adminTeam.form");
  const [query, setQuery] = useState("");
  const q = query.trim().toLowerCase();
  const found = useMemo(
    () =>
      q
        ? profiles
            .filter((p) => p.email.toLowerCase().includes(q) || (p.full_name ?? "").toLowerCase().includes(q))
            .slice(0, MAX_RESULTS)
        : [],
    [profiles, q],
  );

  return (
    <FormSection title={t("account")} description={t("accountHint")}>
      {account ? (
        <div className="ppl-between">
          <div>
            <div className="ppl-name">{account.full_name ?? t("noName")}</div>
            <div className="ppl-mail">{account.email}</div>
            <div className="ppl-mail">{form.show_email_publicly ? t("linkedPublic") : t("linkedPrivate")}</div>
          </div>
          <button type="button" className={BTN_DANGER} disabled={busy} onClick={() => { set("user_id", ""); setQuery(""); }}>
            {t("unlink")}
          </button>
        </div>
      ) : (
        <>
          <div className="adm-find">
            <Search aria-hidden="true" />
            <input
              type="text"
              role="searchbox"
              autoComplete="off"
              value={query}
              onChange={(e) => setQuery(e.target.value)}
              // Enter would save the whole form.
              onKeyDown={(e) => e.key === "Enter" && e.preventDefault()}
              placeholder={t("accountSearch")}
              aria-label={t("accountSearch")}
              disabled={busy}
            />
          </div>
          <div aria-live="polite">
            {q && found.length === 0 && <p className="ppl-quiet">{t("accountNone")}</p>}
            {found.length > 0 && (
              <ul className="af-rows">
                {found.map((p) => (
                  <li key={p.id} className="ppl-between">
                    <div>
                      <div className="ppl-name">{p.full_name ?? t("noName")}</div>
                      <div className="ppl-mail">{p.email}</div>
                    </div>
                    <button
                      type="button"
                      className="adm-link"
                      disabled={busy}
                      onClick={() => { set("user_id", p.id); setQuery(""); }}
                      aria-label={t("linkNamed", { name: p.full_name ?? p.email })}
                    >
                      {t("link")}
                    </button>
                  </li>
                ))}
              </ul>
            )}
          </div>
        </>
      )}
    </FormSection>
  );
}

export function PublishingPanel({
  form,
  set,
  busy,
  errors,
  onLeave,
  initial,
}: Props & { errors: FieldErrors; onLeave: (field: keyof FormState, goingTo: Element | null) => void; initial?: TeamMemberRow }) {
  const t = useTranslations("adminTeam.form");
  return (
    <>
      <FormSection title={t("visibility")}>
        <Switch
          checked={form.is_published}
          onChange={(v) => set("is_published", v)}
          disabled={busy}
          label={t("isPublic")}
          onDescription={t("publicNow")}
          offDescription={t("hiddenNow")}
        />
      </FormSection>
      <FormSection title={t("place")}>
        <Field
          label={t("order")}
          hint={t("orderHint")}
          htmlFor="field-display_order"
          error={errors.display_order && t(`errors.${errors.display_order}`)}
          className="team-order"
        >
          {(p) => (
            <input {...p} type="number" min="0" value={form.display_order} onChange={(e) => set("display_order", e.target.value)} onBlur={(e) => onLeave("display_order", e.relatedTarget)} disabled={busy} />
          )}
        </Field>
      </FormSection>
      {initial && (
        <FormSection title={t("record")}>
          <dl className="ppl-facts">
            <div><dt>{t("createdAt")}</dt><dd><DateText iso={initial.created_at} /></dd></div>
            {initial.updated_at && <div><dt>{t("updatedAt")}</dt><dd><DateText iso={initial.updated_at} /></dd></div>}
          </dl>
        </FormSection>
      )}
    </>
  );
}
