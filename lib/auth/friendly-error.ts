/**
 * Maps a raw Supabase Auth error message to a translation key for a
 * friendly, non-leaking message. Pure and framework-free so it is testable
 * without rendering a component — the caller does `t(classifyAuthError(msg))`.
 *
 * Never returns the raw message: an unrecognised error becomes "errDefault"
 * rather than surfacing internal database/auth-provider details to the user.
 */
export type AuthErrorKey =
  | "errUserExists"
  | "errReservedDomain"
  | "errPasswordLength"
  | "errPasswordWeak"
  | "errPasswordCommon"
  | "errEmailInvalid"
  | "errTooManyRequests"
  | "errNetwork"
  | "errCaptchaFailed"
  | "errEmailSend"
  | "errSignupsClosed"
  | "errAccountNotSaved"
  | "errDefault";

export function classifyAuthError(message: string): AuthErrorKey {
  if (/user already registered/i.test(message)) return "errUserExists";
  // Migration 0068's trigger. GoTrue v2.195 passes the exception text through
  // as it is, so this is the sentence the trigger raises.
  if (/reserved admin domain/i.test(message)) return "errReservedDomain";
  // Any OTHER failure inside the insert (a broken trigger, a missing grant) is
  // our fault, and must not be blamed on the reader's email domain.
  if (/database error/i.test(message)) return "errAccountNotSaved";
  if (/captcha/i.test(message)) return "errCaptchaFailed";
  if (/error sending .*(email|mail)|email address .*not authorized/i.test(message)) return "errEmailSend";
  if (/signups? (are )?(not allowed|disabled)/i.test(message)) return "errSignupsClosed";
  if (/password should be at least/i.test(message)) return "errPasswordLength";
  // Supabase's `password_requirements = "letters_digits"` check (see
  // lib/auth/password-policy.ts) fails with a message shaped like
  // "Password should contain at least one character of each: …".
  if (/password should contain at least one character/i.test(message)) return "errPasswordWeak";
  // The leaked-password check (GOTRUE_PASSWORD_HIBP_ENABLED).
  if (/known to be weak/i.test(message)) return "errPasswordCommon";
  if (/invalid email|email address .*is invalid/i.test(message)) return "errEmailInvalid";
  // "For security purposes, you can only request this after 17 seconds."
  if (/too many requests|rate limit|only request this after/i.test(message)) return "errTooManyRequests";
  // What fetch() throws: Chrome, Safari and Firefox each word it differently.
  if (/network|failed to fetch|load failed/i.test(message)) return "errNetwork";
  return "errDefault";
}
