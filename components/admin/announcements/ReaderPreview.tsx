"use client";

import { useState } from "react";
import { useTranslations } from "next-intl";
import { Bell, X } from "lucide-react";
import Segments from "@/components/admin/content/Segments";
import { PLACES, firstPlace, type Place, type PlacesOn } from "./words";

export type ReaderText = { title: string; summary: string; button?: string };

/** The message as readers meet it: in the bell list, as a banner, on a phone. */
export default function ReaderPreview({
  en,
  km,
  push,
  image,
  on,
  lang,
  onLang,
}: {
  en: ReaderText;
  km: ReaderText;
  /** Its own words for the phone; empty ones fall back to English. */
  push?: { title: string; body: string };
  image?: string | null;
  on: PlacesOn;
  lang: "en" | "km";
  /** Given where the preview is the only place to change the language. */
  onLang?: (lang: "en" | "km") => void;
}) {
  const t = useTranslations("adminAnnouncements.preview");
  const tPlace = useTranslations("adminAnnouncements.place");
  const [chosen, setPlace] = useState<Place | null>(null);
  const place = chosen ?? firstPlace(on);
  const own = lang === "km" ? km : en;
  // Khmer readers get the English when there is no Khmer yet.
  const text = lang === "km" && km.title.trim() ? km : en;
  const title = text.title.trim() || t("title");
  const summary = text.summary.trim();

  return (
    <div className="ct-reader">
      <Segments label={t("place")} value={place} onChange={setPlace} options={PLACES.map((value) => ({ value, label: tPlace(`${value}Short`) }))} />
      <div className="ct-stage" key={place}>
        {place === "inApp" && (
          <div className="ct-note-card">
            <Bell aria-hidden="true" />
            <div>
              {image && (
                // eslint-disable-next-line @next/next/no-img-element
                <img src={image} alt="" />
              )}
              <b dir="auto">{title}</b>
              <p dir="auto">{summary || t("text")}</p>
              <small>{t("now")}</small>
            </div>
          </div>
        )}
        {place === "banner" && (
          <div className="ct-banner">
            <b dir="auto">{title}</b>
            {text.button?.trim() && <u dir="auto">{text.button}</u>}
            <X aria-hidden="true" />
          </div>
        )}
        {place === "push" && (
          <div className="ct-note-card">
            {/* eslint-disable-next-line @next/next/no-img-element */}
            <img src="/logo.png" alt="" className="ct-app-icon" />
            <div>
              <small>PTEC Library · {t("now")}</small>
              <b dir="auto">{push?.title.trim() || en.title.trim() || t("title")}</b>
              <p dir="auto">{push?.body.trim() || en.summary.trim() || t("text")}</p>
            </div>
          </div>
        )}
      </div>
      {!on[place] && <p className="af-hint">{t("off")}</p>}
      {lang === "km" && !own.title.trim() && en.title.trim() && place !== "push" && <p className="ct-warn">{t("noKhmer")}</p>}
      {onLang && (
        <Segments
          label={t("language")}
          value={lang}
          onChange={onLang}
          options={[
            { value: "en", label: "English" },
            { value: "km", label: "ខ្មែរ" },
          ]}
        />
      )}
    </div>
  );
}
