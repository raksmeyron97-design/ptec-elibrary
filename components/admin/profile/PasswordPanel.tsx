"use client";

import { useState, useTransition } from "react";
import { useTranslations } from "next-intl";
import { Check, Eye, EyeOff, KeyRound, ShieldCheck } from "lucide-react";
import { updatePassword } from "@/app/actions/profile";
import { useToast } from "@/components/admin/kit";
import { BTN_PRIMARY, ButtonBusy, StickyActionBar } from "@/components/admin/kit/form";
import Row from "./Row";
import type { PanelProps } from "./types";

const CHECKS = [
  { key: "length", ok: (pw: string) => pw.length >= 8 },
  { key: "capital", ok: (pw: string) => /[A-Z]/.test(pw) },
  { key: "number", ok: (pw: string) => /[0-9]/.test(pw) },
  { key: "symbol", ok: (pw: string) => /[^A-Za-z0-9]/.test(pw) },
] as const;

const STRENGTH = ["weak", "weak", "fair", "good", "strong"] as const;

export default function PasswordPanel({ onError }: PanelProps) {
  const t = useTranslations("adminProfile");
  const toast = useToast();
  const [pending, start] = useTransition();
  const [password, setPassword] = useState("");
  const [again, setAgain] = useState("");
  const [error, setError] = useState<string | null>(null);

  const met = CHECKS.map((c) => c.ok(password));
  const score = met.filter(Boolean).length;
  const strength = STRENGTH[score];
  const matches = again.length > 0 && password === again;
  const ready = password.length >= 8 && matches;

  function submit(e: React.FormEvent<HTMLFormElement>) {
    e.preventDefault();
    const data = new FormData(e.currentTarget);
    setError(null);
    onError(false);
    start(async () => {
      const res = await updatePassword(data);
      if (res?.error) {
        setError(res.error);
        onError(true);
        return;
      }
      setPassword("");
      setAgain("");
      toast.success(t("password.saved"));
    });
  }

  return (
    <form onSubmit={submit} className="af-main">
      <div className="af-panel adm-panel me-password">
        <div>
          {error && <div role="alert" className="af-note af-note--bad me-note">{error}</div>}
          <div className="me-intro">
            <h2>{t("password.title")}</h2>
            <p>{t("password.hint")}</p>
          </div>

          <Row label={t("password.new")} hint={t("password.newHint")}>
            {(control) => (
              <>
                <Secret {...control} name="password" value={password} onChange={setPassword} />
                <div className="me-strength" data-strength={password ? strength : undefined} aria-hidden="true">
                  {CHECKS.map((c, i) => <i key={c.key} data-on={i < score || undefined} />)}
                </div>
                <p className="me-strength-word" role="status">
                  {password ? t(`password.strength.${strength}`) : ""}
                </p>
                <ul className="me-checks">
                  {CHECKS.map((c, i) => (
                    <li key={c.key} data-ok={met[i] || undefined}>
                      <Check aria-hidden="true" />
                      {t(`password.checks.${c.key}`)}
                      {met[i] && <span className="sr-only"> ({t("password.met")})</span>}
                    </li>
                  ))}
                </ul>
              </>
            )}
          </Row>

          <Row
            label={t("password.again")}
            error={again.length > 0 && !matches ? t("password.different") : undefined}
          >
            {(control) => (
              <>
                <Secret {...control} name="confirmPassword" value={again} onChange={setAgain} />
                {matches && <p className="adm-word adm-word--ok">{t("password.same")}</p>}
              </>
            )}
          </Row>
        </div>

        <aside className="me-security" aria-labelledby="me-security">
          <h2 id="me-security" className="af-h">{t("security.title")}</h2>
          <ul>
            <li>
              <ShieldCheck aria-hidden="true" />
              <div>
                <b>{t("security.twoStep")}</b>
                <span>{t("security.twoStepHint")}</span>
              </div>
            </li>
            <li>
              <KeyRound aria-hidden="true" />
              <div>
                <b>{t("security.after")}</b>
                <span>{t("security.afterHint")}</span>
              </div>
            </li>
          </ul>
        </aside>
      </div>

      <StickyActionBar status={<span>{ready ? t("password.ready") : t("password.twice")}</span>}>
        <button type="submit" disabled={pending || !ready} className={BTN_PRIMARY}>
          {pending ? <ButtonBusy label={t("saving")} /> : t("password.save")}
        </button>
      </StickyActionBar>
    </form>
  );
}

function Secret({
  value,
  onChange,
  ...input
}: Omit<React.ComponentProps<"input">, "onChange" | "value"> & {
  value: string;
  onChange: (value: string) => void;
}) {
  const t = useTranslations("adminProfile.password");
  const [shown, setShown] = useState(false);
  return (
    <div className="me-secret">
      <input
        {...input}
        type={shown ? "text" : "password"}
        value={value}
        onChange={(e) => onChange(e.target.value)}
        minLength={8}
        required
        autoComplete="new-password"
      />
      <button type="button" className="adm-act" aria-pressed={shown} aria-label={t("show")} onClick={() => setShown((v) => !v)}>
        {shown ? <EyeOff aria-hidden="true" /> : <Eye aria-hidden="true" />}
      </button>
    </div>
  );
}
