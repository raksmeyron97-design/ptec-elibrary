"use client";

import { useTranslations } from "next-intl";
import { normalizeKhPhone, phoneToIntlDisplay } from "@/lib/system-settings/schemas";
import type { ContactSettings } from "@/lib/system-settings/types";
import { Group, LocalizedFields, TextField, useErrorAt, type FormProps } from "../fields";

export default function ContactForm({ doc, onChange, errors, disabled }: FormProps<ContactSettings>) {
  const t = useTranslations("adminSystemSettings");
  const errorAt = useErrorAt(errors);
  const phone = normalizeKhPhone(doc.phone);
  const setAddress = (next: Partial<ContactSettings["address"]>) => onChange({ ...doc, address: { ...doc.address, ...next } });
  return (
    <>
      <Group title={t("groups.phone")} hint={t("hints.phones")}>
        <div className="af-pair">
          <TextField
            label={t("fields.phone")}
            type="tel"
            value={doc.phone}
            onChange={(v) => onChange({ ...doc, phone: v })}
            error={errorAt("phone")}
            required
            disabled={disabled}
            maxLength={32}
            placeholder="012 345 678"
            hint={phone ? t("hints.phoneShown", { phone: phoneToIntlDisplay(phone) }) : t("hints.phone")}
          />
          <TextField
            label={t("fields.phoneLibrary")}
            type="tel"
            value={doc.phoneLibrary}
            onChange={(phoneLibrary) => onChange({ ...doc, phoneLibrary })}
            error={errorAt("phoneLibrary")}
            required
            disabled={disabled}
            maxLength={32}
            hint={t("hints.phoneLibrary")}
          />
        </div>
      </Group>
      <Group title={t("groups.email")}>
        <div className="af-pair">
          <TextField
            label={t("fields.email")}
            type="email"
            value={doc.email}
            onChange={(email) => onChange({ ...doc, email })}
            error={errorAt("email")}
            required
            disabled={disabled}
            maxLength={254}
            hint={t("hints.email")}
          />
          <TextField
            label={t("fields.emailInternational")}
            type="email"
            value={doc.emailInternational}
            onChange={(emailInternational) => onChange({ ...doc, emailInternational })}
            error={errorAt("emailInternational")}
            disabled={disabled}
            maxLength={254}
            hint={t("hints.emailInternational")}
          />
        </div>
      </Group>
      <Group title={t("groups.address")}>
        <LocalizedFields
          label={t("fields.address")}
          value={{ en: doc.address.en, km: doc.address.km }}
          onChange={setAddress}
          errors={errors}
          path="address"
          disabled={disabled}
          maxLength={300}
          rows={2}
          hint={t("hints.address")}
        />
        <p className="ains-sub">{t("hints.addressParts")}</p>
        <div className="af-pair">
          <TextField label={t("fields.street")} value={doc.address.streetAddress} onChange={(streetAddress) => setAddress({ streetAddress })} error={errorAt("address.streetAddress")} required disabled={disabled} maxLength={160} />
          <TextField label={t("fields.city")} value={doc.address.city} onChange={(city) => setAddress({ city })} error={errorAt("address.city")} required disabled={disabled} maxLength={80} />
          <TextField label={t("fields.country")} value={doc.address.country} onChange={(country) => setAddress({ country })} error={errorAt("address.country")} required disabled={disabled} maxLength={2} hint={t("hints.country")} />
          <TextField label={t("fields.postalCode")} value={doc.address.postalCode} onChange={(postalCode) => setAddress({ postalCode })} error={errorAt("address.postalCode")} disabled={disabled} maxLength={12} />
        </div>
      </Group>
    </>
  );
}
