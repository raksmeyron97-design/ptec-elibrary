"use client";

import { useRef, useState } from "react";
import { useSearchParams } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ExternalLink, Save, Send, Undo2 } from "lucide-react";
import { ConfirmDialog, PageHeader, PageTabs } from "@/components/admin/kit";
import { BlockingPill, ButtonBusy, FormSelect, StickyActionBar, WarningPill, focusFirstInvalidAfterPaint } from "@/components/admin/kit/form";
import { dateTimeFormat, middayOf } from "@/components/admin/dashboard/formatters";
import { Figures } from "@/components/admin/insights/parts";
import { upcomingClosures } from "@/lib/system-settings/hours";
import { diffPaths } from "@/lib/system-settings/schemas";
import { SETTING_SECTIONS, type SettingSection, type SettingsWorkspaceData } from "@/lib/system-settings/types";
import HealthPanel from "./HealthPanel";
import PublishDialog from "./PublishDialog";
import SettingsPreview from "./SettingsPreview";
import VersionsPanel from "./VersionsPanel";
import ContactForm from "./forms/ContactForm";
import HoursForm from "./forms/HoursForm";
import LinksForm from "./forms/LinksForm";
import NamesForm from "./forms/NamesForm";
import SeoForm from "./forms/SeoForm";
import { healthOf } from "./health";
import { changedThings } from "./texts";
import { useSettingsEditor } from "./useSettingsEditor";

type View = SettingSection | "overview" | "versions";

const isSection = (v: string | null): v is SettingSection => (SETTING_SECTIONS as readonly string[]).includes(v ?? "");

/**
 * /admin/system-settings: the forms of the five sections, what is missing on
 * the live site, and everything published before.
 *
 * `?view=` is a section, `overview` (what is missing) or `versions`, so a
 * place in here can be linked to.
 */
export default function SettingsWorkspace({ data, now: nowIso }: { data: SettingsWorkspaceData; now: string }) {
  const t = useTranslations("adminSystemSettings");
  const locale = useLocale();
  const now = new Date(nowIso);
  const asked = useSearchParams().get("view");
  const drafts = SETTING_SECTIONS.filter((s) => data.sections[s].draft);
  const [view, setView] = useState<View>(isSection(asked) || asked === "overview" || asked === "versions" ? asked : (drafts[0] ?? "organization"));
  /** The section to come back to from the other tabs. */
  const [section, setSection] = useState<SettingSection>(isSection(view) ? view : (drafts[0] ?? "organization"));
  const [dialog, setDialog] = useState<"publish" | "discard" | null>(null);
  const formRef = useRef<HTMLDivElement>(null);
  const editor = useSettingsEditor(data, () => focusFirstInvalidAfterPaint(() => formRef.current));
  const { docs, errors, busy } = editor;

  function go(next: View) {
    setView(next);
    if (isSection(next)) setSection(next);
    const url = new URL(window.location.href);
    url.searchParams.set("view", next);
    window.history.replaceState(null, "", url);
  }

  const state = data.sections[section];
  const editable = data.canWrite && data.storageReady;
  const dirty = editor.isDirty(section);
  const changes = changedThings(diffPaths(state.published, docs[section]));
  const found = errors[section] ?? [];
  const health = healthOf(data);
  const name = (s: SettingSection) => t(`sections.${s}.name`);
  const who = (id: string | null) => (id ? (data.actorNames[id] ?? t("unknown")) : t("system"));
  const day = dateTimeFormat(locale, { day: "numeric", month: "short" });
  const fullDay = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric" });
  const time = dateTimeFormat(locale, { day: "numeric", month: "short", year: "numeric", hour: "numeric", minute: "2-digit" });

  const last = SETTING_SECTIONS.map((s) => data.sections[s])
    .filter((s) => s.publishedAt)
    .sort((a, b) => b.publishedAt!.localeCompare(a.publishedAt!))[0];
  const closure = upcomingClosures(now, data.sections.hours.published.closures)[0];

  const word = (s: SettingSection) => {
    if (errors[s]?.length) return { tone: "bad", text: t("state.fix") };
    if (editor.isDirty(s)) return { tone: "wait", text: t("state.unsaved") };
    return data.sections[s].draft ? { tone: "wait", text: t("state.draft") } : { tone: "plain", text: t("state.live") };
  };

  const form = { errors: found, disabled: !editable || busy };
  const forms = {
    organization: <NamesForm {...form} doc={docs.organization} onChange={(d) => editor.setDoc("organization", d)} />,
    contact: <ContactForm {...form} doc={docs.contact} onChange={(d) => editor.setDoc("contact", d)} />,
    hours: <HoursForm {...form} doc={docs.hours} onChange={(d) => editor.setDoc("hours", d)} />,
    links: <LinksForm {...form} doc={docs.links} onChange={(d) => editor.setDoc("links", d)} />,
    seo: <SeoForm {...form} doc={docs.seo} onChange={(d) => editor.setDoc("seo", d)} />,
  };

  return (
    <div className="adm-page ains asys-settings">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          <>
            <a href="/" target="_blank" rel="noreferrer" className="inline-flex min-h-11 items-center gap-2 rounded-lg border border-divider px-4 font-bold">
              <ExternalLink aria-hidden="true" className="h-[18px] w-[18px]" />
              {t("actions.viewSite")}
            </a>
            {editable && drafts.length > 0 && (
              <button
                type="button"
                className="inline-flex min-h-11 items-center gap-2 rounded-lg bg-brand px-4 font-bold"
                onClick={() => {
                  go(drafts.includes(section) ? section : drafts[0]);
                  setDialog("publish");
                }}
              >
                <Send aria-hidden="true" className="h-[18px] w-[18px]" />
                {t("actions.reviewDraft")}
              </button>
            )}
          </>
        }
      />
      <Figures
        label={t("figures.label")}
        items={[
          { key: "drafts", number: drafts.length, label: t("figures.drafts"), note: drafts.length ? drafts.map(name).join(", ") : t("figures.draftsNone") },
          { key: "health", number: health.length, label: t("figures.health"), note: t("figures.healthNote") },
          { key: "last", number: last ? day.format(new Date(last.publishedAt!)) : "–", label: t("figures.last"), note: last ? name(last.section) : t("figures.never") },
          {
            key: "closure",
            number: closure ? fullDay.format(middayOf(closure.from)) : "–",
            label: t("figures.closure"),
            note: closure ? closure.reason[locale === "km" ? "km" : "en"] || closure.reason.en : t("figures.closureNone"),
          },
        ]}
      />
      <PageTabs
        label={t("tabs.label")}
        active={isSection(view) ? "settings" : view}
        onSelect={(key) => go(key === "settings" ? section : (key as View))}
        tabs={[
          { key: "settings", label: t("tabs.settings") },
          { key: "overview", label: t("tabs.health"), count: health.length },
          { key: "versions", label: t("tabs.versions"), count: data.versions.length },
        ]}
      />

      {!data.storageReady && <p role="status" className="ains-note ains-note--bad">{t("errors.notReady")}</p>}
      {data.storageReady && !data.canWrite && <p role="status" className="ains-note">{t("viewOnly")}</p>}

      {view === "overview" && <HealthPanel items={health} onOpen={go} />}
      {view === "versions" && <VersionsPanel data={data} busy={busy} onRestore={editor.restore} />}

      {isSection(view) && (
        <>
          <div className="asys-work">
            <nav className="asys-sections" aria-label={t("tabs.sections")}>
              {SETTING_SECTIONS.map((s) => {
                const { tone, text } = word(s);
                return (
                  <button key={s} type="button" aria-current={s === section ? "true" : undefined} onClick={() => go(s)}>
                    <b>{name(s)}</b>
                    <small className={tone === "plain" ? undefined : `adm-word--${tone}`}>{text}</small>
                  </button>
                );
              })}
            </nav>
            <div className="asys-pick-section">
              <FormSelect
                name=""
                label={t("tabs.sections")}
                value={section}
                onChange={(s) => go(s as SettingSection)}
                options={SETTING_SECTIONS.map((s) => ({ value: s, label: word(s).tone === "plain" ? name(s) : `${name(s)}: ${word(s).text}` }))}
              />
            </div>
            <div key={section} ref={formRef} className="asys-form adm-swap">
              <h2>{name(section)}</h2>
              <p>{t(`sections.${section}.note`)}</p>
              <p className="adm-meta">
                {state.publishedAt
                  ? t("liveNow", { version: state.publishedVersion, date: time.format(new Date(state.publishedAt)), name: who(state.publishedBy) })
                  : t("liveDefault")}
              </p>
              {forms[section]}
            </div>
            <SettingsPreview docs={docs} section={section} now={now} />
          </div>
          {editable && (
            <StickyActionBar
              status={
                found.length > 0 ? (
                  <BlockingPill label={t("bar.fix", { count: found.length })} />
                ) : (
                  <>
                    {dirty ? (
                      <WarningPill label={t("bar.unsaved")} />
                    ) : state.draft ? (
                      <WarningPill label={t("bar.draft", { name: who(state.draftSavedBy) })} />
                    ) : (
                      <span>{t("bar.same")}</span>
                    )}
                    {changes.length > 0 && <span>{t("bar.changes", { count: changes.length })}</span>}
                  </>
                )
              }
            >
              {(state.draft || dirty) && (
                <button type="button" className="adm-link" disabled={busy} onClick={() => setDialog("discard")}>
                  <Undo2 aria-hidden="true" />
                  {t("actions.discard")}
                </button>
              )}
              <button type="button" className="adm-btn" disabled={busy || !dirty} onClick={() => editor.save(section)}>
                {busy && !dialog ? (
                  <ButtonBusy label={t("actions.working")} />
                ) : (
                  <>
                    <Save aria-hidden="true" />
                    {t("actions.save")}
                  </>
                )}
              </button>
              <button type="button" className="adm-btn adm-btn--main" disabled={busy || changes.length === 0} onClick={() => setDialog("publish")}>
                <Send aria-hidden="true" />
                {t("actions.review")}
              </button>
            </StickyActionBar>
          )}
        </>
      )}

      <PublishDialog
        open={dialog === "publish"}
        sectionName={name(section)}
        version={state.publishedVersion + 1}
        live={state.published}
        next={docs[section]}
        changes={changes}
        busy={busy}
        onClose={() => setDialog(null)}
        onPublish={async (comment) => {
          await editor.publish(section, comment);
          setDialog(null);
        }}
      />
      <ConfirmDialog
        open={dialog === "discard"}
        title={t("discard.title", { section: name(section) })}
        description={t("discard.body")}
        confirmLabel={t("actions.discard")}
        busyLabel={t("actions.working")}
        cancelLabel={t("actions.cancel")}
        busy={busy}
        onCancel={() => setDialog(null)}
        onConfirm={async () => {
          await editor.discard(section);
          setDialog(null);
        }}
      />
    </div>
  );
}
