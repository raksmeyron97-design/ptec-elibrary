"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Clock, Mail, MapPin, Phone } from "lucide-react";
import { dateTimeFormat, middayOf } from "@/components/admin/dashboard/formatters";
import { getLibraryStatus } from "@/lib/library-hours";
import { hoursSentence, upcomingClosures, weeklyToOpeningHoursSpec } from "@/lib/system-settings/hours";
import { normalizeKhPhone, phoneToIntlDisplay } from "@/lib/system-settings/schemas";
import type { SectionDocMap, SettingSection } from "@/lib/system-settings/types";

const SITE = "library.ptec.edu.kh";
/** The links of the footer; a link without an address is not drawn there. */
const FOOTER_LINKS = ["website", "facebook", "youtube"] as const;

/** What readers will see once this is published, with the edits in it. */
export default function SettingsPreview({ docs, section, now }: { docs: SectionDocMap; section: SettingSection; now: Date }) {
  const t = useTranslations("adminSystemSettings");
  const locale = useLocale();
  const [lang, setLang] = useState<"en" | "km">(locale === "km" ? "km" : "en");
  const { organization, contact, hours, links, seo } = docs;
  const search = section === "seo";

  const spec = weeklyToOpeningHoursSpec(hours.weekly);
  const open = spec.length > 0 && getLibraryStatus(now, spec).isOpen;
  const next = upcomingClosures(now, hours.closures).find((c) => c.from);
  const phone = normalizeKhPhone(contact.phone);

  return (
    <aside className="asys-preview-side" aria-labelledby="settings-preview">
      <div className="ains-head">
        <h2 id="settings-preview" className="ains-h">
          {t(search ? "preview.search" : "preview.footer")}
        </h2>
        <div className="asys-langs" role="group" aria-label={t("preview.language")}>
          {(["en", "km"] as const).map((l) => (
            <button key={l} type="button" lang={l} aria-pressed={lang === l} onClick={() => setLang(l)}>
              {l === "en" ? "English" : "ខ្មែរ"}
            </button>
          ))}
        </div>
      </div>
      {search ? (
        <div className="asys-result" lang={lang}>
          <small>{SITE}</small>
          <b>{seo.siteTitle || t("preview.noTitle")}</b>
          {/* Khmer readers get the English text while the Khmer one is empty. */}
          <p>{seo.siteDescription[lang] || seo.siteDescription.en || t("preview.noDescription")}</p>
        </div>
      ) : (
        <div className="asys-footer" lang={lang}>
          <b>{organization.libraryName[lang]}</b>
          <p>{organization.name[lang]}</p>
          <ul>
            <li>
              <MapPin aria-hidden="true" />
              {contact.address[lang]}
            </li>
            <li>
              <Phone aria-hidden="true" />
              {phone ? phoneToIntlDisplay(phone) : contact.phone}
            </li>
            <li>
              <Mail aria-hidden="true" />
              {contact.email}
            </li>
            <li>
              <Clock aria-hidden="true" />
              {hoursSentence(lang, hours.weekly)}
            </li>
          </ul>
          <p className="asys-footer-links">
            {FOOTER_LINKS.filter((key) => links[key]).map((key) => (
              <span key={key}>{t(`fields.${key}`)}</span>
            ))}
          </p>
        </div>
      )}
      {section === "hours" && (
        <p className="ains-sub mt-3">
          <b className={`adm-word adm-word--${open ? "ok" : "plain"}`}>{t(open ? "preview.open" : "preview.closed")}</b>{" "}
          {next
            ? t("preview.nextClosure", {
                date: dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" }).format(middayOf(next.from)),
              })
            : t("closures.none")}
        </p>
      )}
      <p className="ains-sub mt-3">{t("preview.note")}</p>
    </aside>
  );
}
