"use client";

import { useLocale, useTranslations } from "next-intl";
import { toKhmerDigits } from "@/lib/ai/citations";
import type { AILocale } from "@/lib/ai/response";

/** The assistant's words, and numbers in the script those words are in. */
export function useAskText() {
  const t = useTranslations("ask");
  const locale: AILocale = useLocale() === "km" ? "km" : "en";
  const num = (n: number) => (locale === "km" ? toKhmerDigits(n) : String(n));
  return { t, locale, num };
}
