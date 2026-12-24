"use client";

import { useTransition } from "react";
import { useLocale, useTranslations } from "next-intl";
// Plain next/navigation on purpose: /admin sits outside the locale-prefixed
// routing scheme — its locale comes from the ptec_locale cookie, so switching
// is a cookie write + refresh, never a path change.
import { useRouter } from "next/navigation";
import { setLocaleCookie } from "@/app/actions/locale";

/** EN/ខ្មែរ segmented toggle for the admin topbar (cookie-driven locale). */
export default function AdminLanguageSwitcher() {
  const locale = useLocale();
  const t = useTranslations("adminShell.locale");
  const router = useRouter();
  const [pending, startTransition] = useTransition();

  function switchTo(next: "en" | "km") {
    if (next === locale || pending) return;
    startTransition(async () => {
      await setLocaleCookie(next);
      router.refresh();
    });
  }

  return (
    <div
      role="group"
      aria-label={t("label")}
      className="adm-lang"
    >
      {(["en", "km"] as const).map((l) => (
        <button
          key={l}
          type="button"
          onClick={() => switchTo(l)}
          aria-pressed={locale === l}
          disabled={pending}
          lang={l}
          className="focus-field"
        >
          {t(l)}
        </button>
      ))}
    </div>
  );
}
