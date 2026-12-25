"use client";

import { useState } from "react";
import { useLocale, useTranslations } from "next-intl";
import { RotateCcw } from "lucide-react";
import { ConfirmDialog } from "@/components/admin/kit";
import { FormSelect } from "@/components/admin/kit/form";
import { dateTimeFormat } from "@/components/admin/dashboard/formatters";
import { Nothing } from "@/components/admin/insights/parts";
import { dayName } from "@/lib/system-settings/hours";
import { SETTING_SECTIONS, type SettingSection, type SettingsWorkspaceData, type SettingVersionRow } from "@/lib/system-settings/types";
import { changedThings, thingName } from "./texts";

const SHOWN_CHANGES = 6;

/** Everything that was ever published. Restoring an old version publishes it
 *  again as a new one, so nothing here is ever lost. */
export default function VersionsPanel({
  data,
  busy,
  onRestore,
}: {
  data: SettingsWorkspaceData;
  busy: boolean;
  onRestore: (section: SettingSection, version: number) => Promise<void>;
}) {
  const t = useTranslations("adminSystemSettings");
  const locale = useLocale();
  const time = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });
  const [only, setOnly] = useState("");
  /** Kept after closing, so the dialog keeps its words while it fades. */
  const [asked, setAsked] = useState<SettingVersionRow | null>(null);
  const [open, setOpen] = useState(false);

  const versions = data.versions.filter((v) => !only || v.section === only);
  const name = (v: SettingVersionRow) => t("versions.name", { section: t(`sections.${v.section}.name`), version: v.version });

  return (
    <div className="adm-swap">
      <div className="asys-versions-head">
        <p className="ains-sub">{t("versions.note")}</p>
        <FormSelect
          name=""
          label={t("versions.section")}
          value={only}
          onChange={setOnly}
          options={[{ value: "", label: t("versions.all") }, ...SETTING_SECTIONS.map((s) => ({ value: s, label: t(`sections.${s}.name`) }))]}
        />
      </div>
      {versions.length === 0 ? (
        <Nothing title={t("versions.none")} />
      ) : (
        <ul className="ains-list">
          {versions.map((v) => {
            const live = data.sections[v.section].publishedVersion === v.version;
            const changes = changedThings(v.changedFields).map((c) => thingName(c, t as never, (d) => dayName(locale === "km" ? "km" : "en", d)));
            return (
              <li key={v.id}>
                <div className="min-w-0">
                  <p className="adm-title">{name(v)}</p>
                  <p className="ains-facts">
                    {live && <b className="adm-word adm-word--ok">{t("versions.live")}</b>}
                    <span>
                      {v.action === "rollback" && v.restoredFrom
                        ? t("versions.restored", { version: v.restoredFrom })
                        : t(v.action === "seed" ? "versions.seed" : "versions.published")}
                    </span>
                    <span>{time.format(new Date(v.publishedAt))}</span>
                    <span>{v.publishedBy ? (data.actorNames[v.publishedBy] ?? t("unknown")) : t("system")}</span>
                  </p>
                  {changes.length > 0 && (
                    <p className="adm-meta">
                      {t("versions.changed", { fields: changes.slice(0, SHOWN_CHANGES).join(", ") })}
                      {changes.length > SHOWN_CHANGES && ` ${t("versions.more", { count: changes.length - SHOWN_CHANGES })}`}
                    </p>
                  )}
                  {v.comment && (
                    <p className="adm-meta" dir="auto">
                      “{v.comment}”
                    </p>
                  )}
                </div>
                {data.canWrite && !live && (
                  <button
                    type="button"
                    className="adm-link"
                    disabled={busy}
                    aria-label={`${t("versions.restore")}: ${name(v)}`}
                    onClick={() => {
                      setAsked(v);
                      setOpen(true);
                    }}
                  >
                    <RotateCcw aria-hidden="true" />
                    {t("versions.restore")}
                  </button>
                )}
              </li>
            );
          })}
        </ul>
      )}
      <ConfirmDialog
        open={open}
        tone="brand"
        title={asked ? t("versions.askTitle", { name: name(asked) }) : ""}
        description={
          asked
            ? `${t("versions.askBody", { version: data.sections[asked.section].publishedVersion + 1 })}${
                data.sections[asked.section].draft ? ` ${t("versions.askDraft")}` : ""
              }`
            : ""
        }
        confirmLabel={t("versions.restore")}
        busyLabel={t("actions.working")}
        cancelLabel={t("actions.cancel")}
        busy={busy}
        onCancel={() => setOpen(false)}
        onConfirm={async () => {
          if (asked) await onRestore(asked.section, asked.version);
          setOpen(false);
        }}
      />
    </div>
  );
}
