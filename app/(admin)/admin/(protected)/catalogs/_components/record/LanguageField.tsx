"use client";

import { useTranslations } from "next-intl";
import { FormSelect } from "@/components/admin/kit/form";

const LANGUAGES = ["km", "en", "fr", "zh", "other"] as const;

export default function LanguageField({
  value,
  onChange,
  disabled,
  error,
}: {
  value: string;
  onChange: (value: string) => void;
  disabled?: boolean;
  error?: string;
}) {
  const t = useTranslations("adminCatalog.form");
  return (
    <FormSelect
      name="language"
      htmlFor="f-language"
      label={t("languageReq")}
      required
      options={LANGUAGES.map((code) => ({ value: code, label: t(`lang.${code}`) }))}
      value={value}
      onChange={onChange}
      disabled={disabled}
      error={error}
    />
  );
}
