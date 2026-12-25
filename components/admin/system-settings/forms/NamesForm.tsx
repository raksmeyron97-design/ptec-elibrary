"use client";

import { useTranslations } from "next-intl";
import type { OrganizationSettings } from "@/lib/system-settings/types";
import { Group, LocalizedFields, TextField, useErrorAt, type FormProps } from "../fields";

export default function NamesForm({ doc, onChange, errors, disabled }: FormProps<OrganizationSettings>) {
  const t = useTranslations("adminSystemSettings");
  const errorAt = useErrorAt(errors);
  return (
    <>
      <Group title={t("groups.institution")}>
        <LocalizedFields
          label={t("fields.name")}
          value={{ en: doc.name.en, km: doc.name.km }}
          onChange={(v) => onChange({ ...doc, name: { ...doc.name, ...v } })}
          errors={errors}
          path="name"
          disabled={disabled}
          maxLength={160}
          hint={t("hints.name")}
        />
        <TextField
          label={t("fields.short")}
          value={doc.name.short}
          onChange={(short) => onChange({ ...doc, name: { ...doc.name, short } })}
          error={errorAt("name.short")}
          required
          disabled={disabled}
          maxLength={24}
          hint={t("hints.short")}
        />
      </Group>
      <Group title={t("groups.library")}>
        <LocalizedFields
          label={t("fields.libraryName")}
          value={doc.libraryName}
          onChange={(libraryName) => onChange({ ...doc, libraryName })}
          errors={errors}
          path="libraryName"
          disabled={disabled}
          maxLength={160}
          hint={t("hints.libraryName")}
        />
      </Group>
    </>
  );
}
