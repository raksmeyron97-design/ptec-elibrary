import type { AuthErrorKey } from "./friendly-error";
import { classifyAuthError } from "./friendly-error";

/** GOTRUE_MAILER_OTP_LENGTH / _OTP_EXP; pinned by lib/auth/signup-email.test.ts. */
export const SIGNUP_CODE_LENGTH = 6;
export const SIGNUP_CODE_TTL_MS = 60 * 60 * 1000;

/**
 * The digits of whatever was typed or pasted. Khmer digits (០-៩) and full-width
 * digits count; spaces, dashes and invisible characters are dropped.
 */
export function normalizeSignupCode(raw: string): string {
  return raw
    .normalize("NFKC")
    .replace(/[\u17e0-\u17e9]/g, (d) => String(d.charCodeAt(0) - 0x17e0))
    .replace(/[^0-9]/g, "")
    .slice(0, SIGNUP_CODE_LENGTH);
}

export type SignupCodeErrorKey =
  | AuthErrorKey
  | "errCodeInvalid"
  | "errCodeExpired"
  | "errCodeTooMany";

/**
 * GoTrue answers "expired or invalid" for a wrong code, an old code AND an
 * address with nothing to confirm, so the message never says which addresses
 * have an account. "Expired" is claimed only when this tab knows the send time.
 */
export function classifyCodeError(
  error: { message: string; status?: number; code?: string },
  sentAt: number | null,
  now: number,
): SignupCodeErrorKey {
  if (error.status === 429) return "errCodeTooMany";
  if (error.code === "otp_expired" || /token has expired or is invalid/i.test(error.message)) {
    return sentAt !== null && now - sentAt >= SIGNUP_CODE_TTL_MS ? "errCodeExpired" : "errCodeInvalid";
  }
  return classifyAuthError(error.message);
}
