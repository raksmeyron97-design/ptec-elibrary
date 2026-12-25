"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { Send } from "lucide-react";
import { ButtonBusy, Field } from "@/components/admin/kit/form";
import StorageDialogShell from "@/components/admin/storage/StorageDialogShell";
import { dayName } from "@/lib/system-settings/hours";
import type { AnySectionDoc } from "@/lib/system-settings/types";
import { thingName, thingValue } from "./texts";

/** The last look before readers see it: every change, live value first. */
export default function PublishDialog({
  open,
  sectionName,
  version,
  live,
  next,
  changes,
  busy,
  onClose,
  onPublish,
}: {
  open: boolean;
  sectionName: string;
  /** The number this will be published as. */
  version: number;
  live: AnySectionDoc;
  next: AnySectionDoc;
  changes: string[];
  busy: boolean;
  onClose: () => void;
  onPublish: (comment: string) => void;
}) {
  const t = useTranslations("adminSystemSettings");
  const locale = useLocale() === "km" ? "km" : "en";
  const [comment, setComment] = useState("");
  const [wasOpen, setWasOpen] = useState(open);
  if (open !== wasOpen) {
    setWasOpen(open);
    if (open) setComment("");
  }
  const words = { on: t("values.on"), off: t("values.off"), closed: t("hours.closed") };
  const value = (doc: AnySectionDoc, thing: string) => thingValue(doc, thing, words) || t("values.empty");
  return (
    <StorageDialogShell
      open={open}
      size="l"
      title={t("publish.title", { section: sectionName })}
      note={t("publish.note")}
      busy={busy}
      onClose={onClose}
      footer={
        <>
          <button type="button" className="adm-btn adm-btn--main" disabled={busy || changes.length === 0} onClick={() => onPublish(comment)}>
            {busy ? (
              <ButtonBusy label={t("actions.publishing")} />
            ) : (
              <>
                <Send aria-hidden="true" />
                {t("publish.confirm", { version })}
              </>
            )}
          </button>
          <button type="button" className="adm-link" disabled={busy} onClick={onClose}>
            {t("actions.cancel")}
          </button>
        </>
      }
    >
      <ul className="asys-changes">
        {changes.map((thing) => (
          <li key={thing}>
            <b>{thingName(thing, t as never, (d) => dayName(locale, d))}</b>
            <span>
              <small>{t("publish.before")}</small>
              {value(live, thing)}
            </span>
            <span>
              <small>{t("publish.after")}</small>
              {value(next, thing)}
            </span>
          </li>
        ))}
      </ul>
      <div className="mt-5">
        <Field label={t("publish.comment")} hint={t("publish.commentHint")}>
          {(p) => <input {...p} type="text" maxLength={500} value={comment} onChange={(e) => setComment(e.target.value)} />}
        </Field>
      </div>
    </StorageDialogShell>
  );
}
