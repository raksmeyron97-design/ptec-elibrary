"use client";

import { useState, useTransition } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { Archive, Copy, Eye, LayoutTemplate, Pencil, Plus, SearchX } from "lucide-react";
import ActionMenu from "@/components/admin/content/ActionMenu";
import Figures from "@/components/admin/content/Figures";
import Pick from "@/components/admin/content/Pick";
import Popup from "@/components/admin/content/Popup";
import { day } from "@/components/admin/content/dates";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { EmptyState, PageHeader, SearchField, useToast } from "@/components/admin/kit";
import { BTN_PRIMARY, BTN_SECONDARY } from "@/components/admin/kit/form";
import { ANNOUNCEMENT_TYPES, normalizePriority, normalizeType } from "@/lib/admin/announcements/shared";
import type { AnnouncementTemplateRow } from "@/lib/admin/announcements/templates";
import { archiveAnnouncementTemplate, duplicateAnnouncementTemplate } from "@/app/(admin)/admin/(protected)/announcements/templates-actions";
import PlaceIcons from "./PlaceIcons";
import ReaderPreview from "./ReaderPreview";
import TemplateEditor from "./TemplateEditor";
import { PRIORITY_WORD } from "./words";

const placesOf = (tpl: AnnouncementTemplateRow) => ({ inApp: tpl.defaultChannels.in_app, banner: tpl.defaultChannels.banner, push: tpl.defaultChannels.push });

/** The ready-made texts: a list, and beside it the chosen one as readers see it. */
export default function AnnouncementTemplatesClient({ templates, canWrite }: { templates: AnnouncementTemplateRow[]; canWrite: boolean }) {
  const t = useTranslations("adminAnnouncements.templates");
  const tType = useTranslations("adminAnnouncements.type");
  const tPriority = useTranslations("adminAnnouncements.filters.priority");
  const locale = useLocale();
  const nf = numberFormat(locale);
  const router = useRouter();
  const toast = useToast();
  const [, startTransition] = useTransition();
  const [busy, setBusy] = useState(false);
  const [query, setQuery] = useState("");
  const [kind, setKind] = useState("all");
  const [openId, setOpenId] = useState<string | null>(null);
  const [popupOpen, setPopupOpen] = useState(false);
  const [editing, setEditing] = useState<{ template: AnnouncementTemplateRow | null } | null>(null);

  const words = query.trim().toLowerCase();
  const shown = templates.filter(
    (tpl) => (kind === "all" || normalizeType(tpl.type) === kind) && (!words || [tpl.name, tpl.titleEn, tpl.titleKm].some((text) => text?.toLowerCase().includes(words))),
  );
  const current = shown.find((tpl) => tpl.id === openId) ?? shown[0] ?? null;
  const bilingual = templates.filter((tpl) => tpl.titleKm?.trim()).length;

  async function run(work: () => Promise<unknown>, done: string) {
    setBusy(true);
    try {
      await work();
      toast.success(t(`toasts.${done}`));
      startTransition(() => router.refresh());
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t("toasts.failed"));
    } finally {
      setBusy(false);
    }
  }

  function open(id: string) {
    setOpenId(id);
    // Without room for the panel at the side, it opens as a popup.
    if (!window.matchMedia("(min-width: 1200px)").matches) setPopupOpen(true);
  }
  const use = (tpl: AnnouncementTemplateRow, className: string, label: string) =>
    canWrite && (
      <Link href={`/admin/announcements/new?template=${tpl.id}`} className={className} aria-label={`${label}: ${tpl.name}`}>
        {label}
      </Link>
    );

  return (
    <div className="adm-page">
      <PageHeader
        title={t("title")}
        description={t("description")}
        actions={
          canWrite && (
            <button type="button" className="ct-add" onClick={() => setEditing({ template: null })}>
              <Plus aria-hidden="true" /> {t("newTemplate")}
            </button>
          )
        }
      />
      <Figures
        figures={[
          { key: "all", label: t("figures.all"), value: nf.format(templates.length), note: t("figures.allNote") },
          { key: "both", label: t("figures.both"), value: nf.format(bilingual), note: t("figures.bothNote", { count: templates.length - bilingual }) },
          { key: "push", label: t("figures.push"), value: nf.format(templates.filter((tpl) => tpl.defaultChannels.push).length), note: t("figures.pushNote") },
        ]}
      />

      {templates.length === 0 ? (
        <EmptyState icon={<LayoutTemplate />} title={t("emptyTitle")} description={t("emptyDescription")} />
      ) : (
        <div className="ct-split">
          <div>
            <div className="adm-tools ct-tools">
              <SearchField value={query} onChange={setQuery} placeholder={t("search")} />
              <Pick name="kind" label={t("typeField")} value={kind} onChange={setKind} options={[{ value: "all", label: t("allKinds") }, ...ANNOUNCEMENT_TYPES.map((type) => ({ value: type, label: tType(type) }))]} />
            </div>
            <p className="ct-count" role="status">{t("count", { count: shown.length })}</p>
            {shown.length === 0 ? (
              <EmptyState icon={<SearchX />} title={t("noMatch")} description={t("noMatchHint")} />
            ) : (
              <ul className="ct-templates">
                {shown.map((tpl) => {
                  const priority = normalizePriority(tpl.priority);
                  return (
                    <li key={tpl.id} data-current={tpl.id === current?.id || undefined}>
                      <button type="button" className="ct-template" aria-current={tpl.id === current?.id || undefined} onClick={() => open(tpl.id)}>
                        <b dir="auto">{tpl.name}</b>
                        <span dir="auto">{(locale === "km" && tpl.titleKm) || tpl.titleEn}</span>
                        <span className="ct-tags">
                          {priority !== "normal" && <span className={PRIORITY_WORD[priority]}>{tPriority(priority)}</span>}
                          <span>{tType(normalizeType(tpl.type))}</span>
                          {!tpl.titleKm?.trim() && <span className="ct-warn">{t("noKhmer")}</span>}
                        </span>
                      </button>
                      <PlaceIcons on={placesOf(tpl)} />
                      {use(tpl, "adm-btn", t("apply"))}
                      <ActionMenu
                        label={t("menuFor", { name: tpl.name })}
                        busy={busy}
                        groups={[
                          [
                            { key: "preview", label: t("preview"), icon: Eye, run: () => open(tpl.id) },
                            canWrite && { key: "edit", label: t("edit"), icon: Pencil, run: () => setEditing({ template: tpl }) },
                            canWrite && { key: "copy", label: t("duplicate"), icon: Copy, run: () => run(() => duplicateAnnouncementTemplate(tpl.id), "duplicated") },
                          ],
                          [canWrite && { key: "archive", label: t("archive"), icon: Archive, run: () => run(() => archiveAnnouncementTemplate(tpl.id), "archived") }],
                        ]}
                      />
                    </li>
                  );
                })}
              </ul>
            )}
          </div>
          {current && (
            <aside aria-label={current.name}>
              <h2 className="af-h mb-4" dir="auto">{current.name}</h2>
              <TemplateView key={current.id} template={current} />
              <div className="ct-do mt-6">
                {use(current, "adm-btn adm-btn--main", t("useThis"))}
                {canWrite && (
                  <button type="button" className="adm-btn" onClick={() => setEditing({ template: current })}>
                    <Pencil aria-hidden="true" /> {t("edit")}
                  </button>
                )}
              </div>
            </aside>
          )}
        </div>
      )}

      <Popup
        open={popupOpen && current !== null}
        onClose={() => setPopupOpen(false)}
        title={current?.name ?? ""}
        size="s"
        foot={
          current && canWrite ? (
            <>
              <button type="button" className={BTN_SECONDARY} onClick={() => { setPopupOpen(false); setEditing({ template: current }); }}>{t("edit")}</button>
              {use(current, BTN_PRIMARY, t("useThis"))}
            </>
          ) : undefined
        }
      >
        {current && <TemplateView key={current.id} template={current} />}
      </Popup>

      <TemplateEditor
        editing={editing}
        onClose={() => setEditing(null)}
        onSaved={() => {
          setEditing(null);
          startTransition(() => router.refresh());
        }}
      />
    </div>
  );
}

function TemplateView({ template: tpl }: { template: AnnouncementTemplateRow }) {
  const t = useTranslations("adminAnnouncements.templates");
  const tType = useTranslations("adminAnnouncements.type");
  const tPriority = useTranslations("adminAnnouncements.filters.priority");
  const locale = useLocale();
  const [lang, setLang] = useState<"en" | "km">(locale === "km" && tpl.titleKm ? "km" : "en");
  const button = lang === "km" ? tpl.ctaLabelKm || tpl.ctaLabelEn : tpl.ctaLabelEn || tpl.ctaLabelKm;
  return (
    <>
      <ReaderPreview
        en={{ title: tpl.titleEn, summary: tpl.summaryEn ?? "", button: tpl.ctaLabelEn ?? "" }}
        km={{ title: tpl.titleKm ?? "", summary: tpl.summaryKm ?? "", button: tpl.ctaLabelKm ?? "" }}
        on={placesOf(tpl)}
        lang={lang}
        onLang={setLang}
      />
      <dl className="ct-facts mt-5">
        <dt>{t("typeField")}</dt>
        <dd>{tType(normalizeType(tpl.type))}</dd>
        <dt>{t("priorityField")}</dt>
        <dd>{tPriority(normalizePriority(tpl.priority))}</dd>
        <dt>{t("buttonOpens")}</dt>
        <dd>{tpl.ctaUrl ? [button, tpl.ctaUrl].filter(Boolean).join(" · ") : t("noButton")}</dd>
        <dt>{t("changed")}</dt>
        <dd>{day(tpl.updatedAt, locale)}</dd>
      </dl>
    </>
  );
}
