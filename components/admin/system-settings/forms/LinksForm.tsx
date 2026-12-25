"use client";

import { useTranslations } from "next-intl";
import type { LinksSettings } from "@/lib/system-settings/types";
import { Group, TextField, useErrorAt, type FormProps } from "../fields";

const GROUPS: { title: string; links: { key: keyof LinksSettings; required?: true }[] }[] = [
  {
    title: "pages",
    links: [{ key: "website", required: true }, { key: "facebook", required: true }, { key: "messenger" }, { key: "youtube" }, { key: "telegram" }],
  },
  { title: "map", links: [{ key: "mapPlace", required: true }, { key: "mapEmbed" }] },
];

export default function LinksForm({ doc, onChange, errors, disabled }: FormProps<LinksSettings>) {
  const t = useTranslations("adminSystemSettings");
  const errorAt = useErrorAt(errors);
  return GROUPS.map((group) => (
    <Group key={group.title} title={t(`groups.${group.title}` as never)} hint={group.title === "pages" ? t("hints.links") : undefined}>
      {group.links.map(({ key, required }) => (
        <TextField
          key={key}
          label={t(`fields.${key}`)}
          type="url"
          value={doc[key]}
          onChange={(v) => onChange({ ...doc, [key]: v })}
          error={errorAt(key)}
          required={required}
          disabled={disabled}
          maxLength={2000}
          placeholder="https://"
          hint={t(`hints.${key}`)}
        />
      ))}
    </Group>
  ));
}
