"use client";

import { useEffect, useRef, useState } from "react";
import Link from "next/link";
import { useTranslations } from "next-intl";
import { AlertCircle, CheckCircle2, Loader2, MailCheck } from "lucide-react";
import type { TurnstileInstance } from "@marsidev/react-turnstile";
import { normalizeSignupCode, SIGNUP_CODE_LENGTH } from "@/lib/auth/signup-code";
import TurnstileField from "./TurnstileField";

const RESEND_COOLDOWN_SECONDS = 30;

type Result = { ok: true } | { ok: false; error: string };

/**
 * Code entry, the second half of signing up by email.
 *
 * A successful signUp() does NOT prove an email was sent: for an address that
 * already has a confirmed account (including one made with Google), GoTrue
 * answers success and sends nothing. This screen says so to EVERYONE instead of
 * reading `identities`, so it never confirms which addresses have an account.
 *
 * The cooldown is a courtesy against double-clicks. GoTrue's email limit and
 * the gateway's limit on /auth/v1/verify are the real controls.
 */
export default function VerifyCodeStep({
  email,
  onVerify,
  onResend,
  onChangeEmail,
}: {
  email: string;
  onVerify: (code: string) => Promise<Result>;
  onResend: (captchaToken: string) => Promise<Result>;
  onChangeEmail: () => void;
}) {
  const t = useTranslations("auth");
  const [code, setCode] = useState("");
  const [verifying, setVerifying] = useState(false);
  const [codeError, setCodeError] = useState<string | null>(null);

  const [resending, setResending] = useState(false);
  const [resent, setResent] = useState(false);
  const [resendError, setResendError] = useState<string | null>(null);
  const [cooldown, setCooldown] = useState(0);
  const [captchaToken, setCaptchaToken] = useState<string>();
  const turnstileRef = useRef<TurnstileInstance>(null);
  const inputRef = useRef<HTMLInputElement>(null);

  useEffect(() => {
    inputRef.current?.focus();
  }, []);

  useEffect(() => {
    if (cooldown <= 0) return;
    const timer = setInterval(() => setCooldown((s) => Math.max(0, s - 1)), 1000);
    return () => clearInterval(timer);
  }, [cooldown]);

  async function handleVerify(e: React.FormEvent) {
    e.preventDefault();
    if (verifying) return;
    if (code.length !== SIGNUP_CODE_LENGTH) {
      setCodeError(t("errCodeFormat"));
      inputRef.current?.focus();
      return;
    }
    setCodeError(null);
    setVerifying(true);
    const result = await onVerify(code);
    // On success the page is navigating away, so the button stays busy.
    if (result.ok) return;
    setVerifying(false);
    setCodeError(result.error);
    inputRef.current?.focus();
  }

  async function handleResend() {
    setResent(false);
    if (!captchaToken) {
      setResendError(t("errCaptchaRequired"));
      return;
    }
    setResending(true);
    setResendError(null);
    const result = await onResend(captchaToken);
    // A token works once, whatever the answer was.
    setCaptchaToken(undefined);
    turnstileRef.current?.reset();
    setResending(false);
    if (result.ok) {
      setResent(true);
      setCode("");
      setCodeError(null);
      setCooldown(RESEND_COOLDOWN_SECONDS);
      inputRef.current?.focus();
    } else {
      setResendError(result.error);
    }
  }

  return (
    <div className="flex flex-col items-center text-center">
      <div className="mb-6 flex h-16 w-16 items-center justify-center rounded-full bg-success-soft text-success-text">
        <MailCheck className="h-8 w-8" aria-hidden="true" />
      </div>
      <h1 className="text-3xl font-bold text-text-heading">{t("checkEmailTitle")}</h1>
      <p className="mt-3 text-text-muted">{t("checkEmailSentTo")}</p>
      <p className="mt-1 break-all text-lg font-semibold text-text-heading" dir="auto">{email}</p>
      <button
        type="button"
        onClick={onChangeEmail}
        className="mt-1 min-h-6 text-sm font-semibold text-brand hover:underline"
      >
        {t("changeEmail")}
      </button>

      <form onSubmit={handleVerify} noValidate className="mt-6 w-full text-left">
        <label htmlFor="signup-code" className="mb-1.5 block text-sm font-semibold text-text-body">
          {t("codeLabel")}
        </label>
        <input
          ref={inputRef}
          id="signup-code"
          type="text"
          inputMode="numeric"
          autoComplete="one-time-code"
          autoCorrect="off"
          spellCheck={false}
          value={code}
          onChange={(e) => { setCode(normalizeSignupCode(e.target.value)); setCodeError(null); }}
          aria-invalid={codeError ? true : undefined}
          aria-describedby={codeError ? "signup-code-error signup-code-hint" : "signup-code-hint"}
          className={`focus-field h-14 w-full rounded-xl border bg-bg-surface px-4 text-center font-mono text-2xl font-semibold tracking-[0.4em] text-text-heading outline-none transition ${
            codeError ? "border-danger-line" : "border-divider"
          }`}
        />
        {codeError && (
          <p id="signup-code-error" role="alert" className="mt-1.5 flex items-start gap-1 text-sm text-danger-text">
            <AlertCircle className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
            {codeError}
          </p>
        )}
        <p id="signup-code-hint" className="mt-1.5 text-sm leading-relaxed text-text-muted">
          {t("checkEmailInstructions")}
        </p>
        <button
          type="submit"
          disabled={verifying}
          className="mt-4 flex h-12 w-full items-center justify-center gap-2 rounded-xl bg-brand text-sm font-semibold text-brand-contrast shadow-sm transition hover:bg-brand-hover hover:shadow-md disabled:cursor-not-allowed disabled:opacity-60 motion-safe:active:scale-[0.99]"
        >
          {verifying ? (<><Loader2 className="h-4 w-4 animate-spin" aria-hidden="true" /> {t("verifyingCode")}</>) : t("verifyCode")}
        </button>
      </form>

      <div className="mt-7 w-full space-y-3 border-t border-divider pt-5 text-sm text-text-muted">
        <p>{t("checkEmailSpam")}</p>
        <button
          type="button"
          onClick={handleResend}
          disabled={resending || cooldown > 0}
          className="min-h-6 font-semibold text-brand hover:underline disabled:cursor-not-allowed disabled:text-text-muted disabled:no-underline"
        >
          {resending ? t("resendSending") : cooldown > 0 ? t("resendCooldown", { seconds: cooldown }) : t("resendVerification")}
        </button>
        <p role="status" className="text-success-text">
          {resent && (
            <span className="inline-flex items-start gap-1.5">
              <CheckCircle2 className="mt-0.5 h-4 w-4 shrink-0" aria-hidden="true" />
              {t("resendSent")}
            </span>
          )}
        </p>
        {resendError && <p role="alert" className="text-danger-text">{resendError}</p>}
        {cooldown === 0 && (
          <TurnstileField
            ref={turnstileRef}
            onSuccess={(token) => { setCaptchaToken(token); setResendError(null); }}
            onExpire={() => setCaptchaToken(undefined)}
            onError={() => setCaptchaToken(undefined)}
          />
        )}
        <p className="leading-relaxed">
          {t("checkEmailExisting")}{" "}
          <Link href="/auth/login" className="font-semibold text-brand hover:underline">{t("backToLogin")}</Link>
          {" · "}
          <Link href="/auth/forgot-password" className="font-semibold text-brand hover:underline">{t("resetPasswordTitle")}</Link>
        </p>
      </div>
    </div>
  );
}
