"use client";

import { useEffect, useMemo, useState } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { createDraftAnnouncement, estimateAudienceAction, publishAnnouncement, updateAnnouncement } from "@/app/(admin)/admin/(protected)/announcements/actions";
import Popup from "@/components/admin/content/Popup";
import Steps from "@/components/admin/content/Steps";
import { numberFormat } from "@/components/admin/dashboard/formatters";
import { useToast } from "@/components/admin/kit";
import {
  BTN_PRIMARY,
  BTN_QUIET,
  BTN_SECONDARY,
  ButtonBusy,
  ContextPanel,
  Field,
  FormShell,
  SaveStatus,
  StickyActionBar,
  focusFirstInvalidAfterPaint,
  useDirtyGuard,
} from "@/components/admin/kit/form";
import type { AnnouncementStatus } from "@/lib/admin/announcements/shared";
import type { AnnouncementInput } from "@/lib/admin/announcements/validation";
import ReaderPreview from "../ReaderPreview";
import { STAGES, errorKey, problemsOf, type Stage } from "./composer-stage";
import MessageFields from "./MessageFields";
import ReadersFields from "./ReadersFields";
import SendFields, { SendSummary } from "./SendFields";

type Saving = "draft" | "schedule" | "publish";

export default function AnnouncementComposer({
  mode,
  announcementId,
  initial,
  initialStage = "message",
  canPush,
  status = "draft",
  description,
}: {
  mode: "create" | "edit";
  announcementId?: string;
  initial: AnnouncementInput;
  initialStage?: Stage;
  canPush: boolean;
  status?: AnnouncementStatus;
  description: string;
}) {
  const t = useTranslations("adminAnnouncements.composer");
  const tAll = useTranslations("adminAnnouncements");
  const locale = useLocale();
  const router = useRouter();
  const toast = useToast();

  const [value, setValue] = useState<AnnouncementInput>(initial);
  const [stage, setStage] = useState<Stage>(initialStage);
  const [lang, setLang] = useState<"en" | "km">("en");
  const [dirty, setDirty] = useState(false);
  const [tried, setTried] = useState(false);
  const [saving, setSaving] = useState<Saving | null>(null);
  const [uploading, setUploading] = useState(false);
  const [currentId, setCurrentId] = useState(announcementId);
  const [confirmOpen, setConfirmOpen] = useState(false);
  const [typed, setTyped] = useState("");
  const estimate = useEstimate(value.audience);
  useDirtyGuard(dirty);

  const problems = useMemo(() => problemsOf(value), [value]);
  const errorOf = (field: string) => (tried && STAGES.some((s) => problems[s][field]) ? t(`errors.${errorKey(field)}`) : undefined);

  function onChange(patch: Partial<AnnouncementInput>) {
    setValue((prev) => ({ ...prev, ...patch }));
    setDirty(true);
  }
  function goTo(next: Stage) {
    setStage(next);
    document.querySelector(".adm-main")?.scrollTo({ top: 0 });
  }
  /** Opens the first of these stages that has a problem. True when there is none. */
  function allGood(stages: Stage[], only?: string[]): boolean {
    const wrong = stages.find((s) => Object.keys(problems[s]).some((field) => !only || only.includes(field)));
    if (!wrong) return true;
    setTried(true);
    goTo(wrong);
    if (wrong === "message" && !problems.message.internalName && problems.message["content.en.title"]) setLang("en");
    focusFirstInvalidAfterPaint(() => document.querySelector<HTMLElement>(".af-shell"));
    return false;
  }

  async function persist(): Promise<string> {
    if (currentId) {
      await updateAnnouncement(currentId, value);
      return currentId;
    }
    const { id } = await createDraftAnnouncement(value);
    setCurrentId(id);
    return id;
  }

  async function work(kind: Saving, run: () => Promise<void>, failed: string) {
    setSaving(kind);
    try {
      await run();
    } catch (err) {
      toast.error(err instanceof Error ? err.message : t(`toasts.${failed}`));
    } finally {
      setSaving(null);
    }
  }

  function save() {
    // A draft needs only its name and an English title.
    if (!allGood(["message"], ["internalName", "content.en.title"])) return;
    // A new time takes effect only by scheduling again.
    if (status === "scheduled" && value.schedule.mode === "schedule" && value.schedule.scheduledAt !== initial.schedule.scheduledAt) return schedule();
    return work("draft", async () => {
      const id = await persist();
      setDirty(false);
      toast.success(t(status === "draft" ? "toasts.draftSaved" : "toasts.saved"));
      if (mode === "create") router.push(`/admin/announcements/${id}/edit?step=${stage}`);
    }, "saveFailed");
  }

  function schedule() {
    if (!allGood(STAGES)) return;
    return work("schedule", async () => {
      const id = await persist();
      await publishAnnouncement(id, { mode: "schedule", scheduledAt: value.schedule.scheduledAt });
      setDirty(false);
      toast.success(t("toasts.scheduled"));
      router.push(`/admin/announcements/${id}`);
    }, "scheduleFailed");
  }

  function publishNow() {
    setConfirmOpen(false);
    return work("publish", async () => {
      const id = await persist();
      const result = await publishAnnouncement(id, { mode: "now" });
      setDirty(false);
      toast.success(result.status === "active" ? t("toasts.published") : t("toasts.publishing", { devices: result.estimatedDevices }));
      router.push(`/admin/announcements/${id}`);
    }, "publishFailed");
  }

  function send() {
    if (value.schedule.mode === "schedule") return schedule();
    if (!allGood(STAGES)) return;
    // A push cannot be taken back, so it is confirmed first.
    if (!value.channels.push) return publishNow();
    setTyped("");
    setConfirmOpen(true);
  }

  const busy = saving !== null || uploading;
  const index = STAGES.indexOf(stage);
  const next = STAGES[index + 1];
  const later = value.schedule.mode === "schedule";
  const devices = estimate.data?.deviceCount ?? 0;
  const mustType = value.priority === "urgent" || devices > 500;
  const nf = numberFormat(locale);
  const count = (n: number | undefined) => (estimate.busy ? "…" : n === undefined ? "–" : nf.format(n));
  const step = { value, onChange, errorOf };

  return (
    <FormShell
      backHref="/admin/announcements"
      backLabel={tAll("title")}
      title={mode === "create" ? t("createTitle") : t("editTitle")}
      twoTone
      description={description}
      contentKey={stage}
      headerActions={
        <Steps
          label={t("steps.navAria")}
          active={stage}
          onSelect={(key) => goTo(key as Stage)}
          steps={STAGES.map((key, i) => ({
            key,
            label: t(`steps.${key}`),
            state: Object.keys(problems[key]).length > 0 ? (tried ? "error" : undefined) : mode === "edit" || i < index ? "done" : undefined,
          }))}
        />
      }
      context={
        <ContextPanel title={t("readersGet")}>
          <ReaderPreview en={{ ...value.content.en, button: value.content.en.ctaLabel }} km={{ ...value.content.km, button: value.content.km.ctaLabel }} push={value.push} image={value.imageUrl} on={value.channels} lang={lang} />
          <dl className="ct-triple ct-rule" aria-live="polite">
            <div><dt>{t("audience.readersAbout")}</dt><dd>{count(estimate.data?.recipientCount)}</dd></div>
            <div><dt>{t("audience.devicesAbout")}</dt><dd>{count(estimate.data?.deviceCount)}</dd></div>
          </dl>
          <p className="af-hint">{t("audience.estimateDisclaimer")}</p>
        </ContextPanel>
      }
      actions={
        <StickyActionBar
          status={
            <SaveStatus
              state={saving ? "saving" : dirty ? "dirty" : "idle"}
              labels={{ idle: mode === "create" ? t("notSaved") : tAll(`status.${status}`), dirty: t("unsaved"), saving: t("saving"), error: t("toasts.saveFailed"), savedAgo: () => t("toasts.saved") }}
            />
          }
        >
          <button type="button" className={`${BTN_QUIET} max-sm:hidden`} onClick={() => router.push("/admin/announcements")}>{t("cancel")}</button>
          <button type="button" className={BTN_SECONDARY} disabled={busy} onClick={save}>
            {saving === "draft" ? <ButtonBusy label={t("saving")} /> : status === "draft" ? t("saveDraftShort") : t("saveChanges")}
          </button>
          {next ? (
            <button type="button" className={BTN_PRIMARY} onClick={() => goTo(next)}>
              {t(`nextStep.${next}`)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="button" className={BTN_PRIMARY} disabled={busy || (value.channels.push && !canPush)} onClick={send}>
              {saving === "schedule" || saving === "publish" ? <ButtonBusy label={t("saving")} /> : later ? t("review.scheduleAction") : t("review.publishAction")}
            </button>
          )}
        </StickyActionBar>
      }
    >
      {stage === "message" && <MessageFields {...step} lang={lang} onLang={setLang} onUploading={setUploading} />}
      {stage === "readers" && <ReadersFields {...step} canPush={canPush} />}
      {stage === "send" && <SendFields {...step} canPush={canPush} />}

      <Popup
        open={confirmOpen}
        onClose={() => setConfirmOpen(false)}
        title={t("review.confirmTitle")}
        size="s"
        foot={
          <>
            <button type="button" className={BTN_QUIET} onClick={() => setConfirmOpen(false)}>{t("review.confirmBack")}</button>
            <button type="button" className={BTN_PRIMARY} disabled={mustType && typed.trim().toUpperCase() !== "SEND"} onClick={publishNow}>{t("review.confirmSend")}</button>
          </>
        }
      >
        <p className="mb-4">{t("review.confirmBody", { devices })}</p>
        <SendSummary value={value} />
        {mustType && (
          <Field label={t("review.confirmTypeSend")} className="mt-5">
            {(p) => <input {...p} value={typed} placeholder="SEND" autoComplete="off" data-autofocus onChange={(e) => setTyped(e.target.value)} />}
          </Field>
        )}
      </Popup>
    </FormShell>
  );
}

/** About how many readers and devices the chosen audience has. The server
 *  counts again for real when the announcement goes out. */
function useEstimate(audience: AnnouncementInput["audience"]) {
  const rule = JSON.stringify({ type: audience.type, roles: audience.roles, userIds: audience.userIds });
  const [result, setResult] = useState<{ rule: string; data: { recipientCount: number; deviceCount: number } | null } | null>(null);
  useEffect(() => {
    let gone = false;
    const timer = setTimeout(() => {
      estimateAudienceAction(JSON.parse(rule))
        .catch(() => null)
        .then((data) => { if (!gone) setResult({ rule, data }); });
    }, 400);
    return () => {
      gone = true;
      clearTimeout(timer);
    };
  }, [rule]);
  return { busy: result?.rule !== rule, data: result?.data ?? null };
}
