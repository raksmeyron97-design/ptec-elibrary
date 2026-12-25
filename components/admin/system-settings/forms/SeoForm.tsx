"use client";

import { useTranslations } from "next-intl";
import { Switch } from "@/components/admin/kit/form";
import type { SeoSettings } from "@/lib/system-settings/types";
import { Group, LocalizedFields, TextField, useErrorAt, type FormProps } from "../fields";

export default function SeoForm({ doc, onChange, errors, disabled }: FormProps<SeoSettings>) {
  const t = useTranslations("adminSystemSettings");
  const errorAt = useErrorAt(errors);
  const token = (key: "google" | "bing") => (
    <TextField
      label={t(`fields.${key}`)}
      value={doc.verification[key]}
      onChange={(v) => onChange({ ...doc, verification: { ...doc.verification, [key]: v } })}
      error={errorAt(`verification.${key}`)}
      disabled={disabled}
      maxLength={120}
    />
  );
  return (
    <>
      <Group title={t("groups.titles")}>
        <TextField label={t("fields.siteTitle")} value={doc.siteTitle} onChange={(siteTitle) => onChange({ ...doc, siteTitle })} error={errorAt("siteTitle")} required disabled={disabled} maxLength={70} hint={t("hints.siteTitle")} />
        <div className="af-pair">
          <TextField label={t("fields.titleTemplate")} value={doc.titleTemplate} onChange={(titleTemplate) => onChange({ ...doc, titleTemplate })} error={errorAt("titleTemplate")} required disabled={disabled} maxLength={70} hint={t("hints.titleTemplate", { sign: "%s" })} />
          <TextField label={t("fields.siteName")} value={doc.siteName} onChange={(siteName) => onChange({ ...doc, siteName })} error={errorAt("siteName")} required disabled={disabled} maxLength={70} hint={t("hints.siteName")} />
        </div>
      </Group>
      <Group title={t("groups.description")}>
        <LocalizedFields
          label={t("fields.siteDescription")}
          value={doc.siteDescription}
          onChange={(siteDescription) => onChange({ ...doc, siteDescription })}
          errors={errors}
          path="siteDescription"
          requiredKm={false}
          disabled={disabled}
          maxLength={300}
          rows={4}
          hint={t("hints.siteDescription")}
        />
      </Group>
      <Group title={t("groups.engines")} hint={t("hints.engines")}>
        <Switch
          checked={doc.indexingEnabled}
          onChange={(indexingEnabled) => onChange({ ...doc, indexingEnabled })}
          disabled={disabled}
          label={t("fields.indexing")}
          onDescription={t("hints.indexingOn")}
          offDescription={<p className="ains-note ains-note--bad">{t("hints.indexingOff")}</p>}
        />
      </Group>
      <Group title={t("groups.verification")} hint={t("hints.verification")}>
        <div className="af-pair">
          {token("google")}
          {token("bing")}
        </div>
      </Group>
    </>
  );
}
