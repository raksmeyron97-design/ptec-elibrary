import { bookLanguageCode } from "@/lib/books/language";

const NAMED = ["km", "en", "fr", "zh"];

/** The stored language in the reader's own language; an unknown one as it is stored. */
export function languageLabel(raw: string, t: (key: string) => string): string {
  const code = bookLanguageCode(raw);
  return code && NAMED.includes(code) ? t(code) : raw;
}
