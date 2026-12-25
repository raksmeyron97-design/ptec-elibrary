"use client";

import { useEffect, useMemo, useRef, useState, useTransition } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight } from "lucide-react";
import { savePath } from "@/app/actions/learning-paths";
import type { LearningPathDetail, LearningPathStatus } from "@/app/actions/learning-paths";
import Steps from "@/components/admin/content/Steps";
import { day, fromTimeInput } from "@/components/admin/content/dates";
import { BTN_PRIMARY, BTN_QUIET, BTN_SECONDARY, ButtonBusy, FormShell, SaveStatus, StickyActionBar, focusFirstInvalidAfterPaint, useDirtyGuard } from "@/components/admin/kit/form";
import { slugify } from "@/lib/books";
import PathDetailsFields from "./PathDetailsFields";
import PathModules from "./PathModules";
import PathPublishFields from "./PathPublishFields";
import PathSummary from "./PathSummary";
import { checkPath, draftOf, inputOf, type PathDraft, type PathIssue, type Stage } from "./path-editor";

const STAGES: Stage[] = ["details", "curriculum", "publish"];
/** What the server keeps; covers and flags the editor adds are not a change. */
const snapshotOf = (d: PathDraft) => JSON.stringify([inputOf(d), d.status, d.scheduledAt, d.featured]);

export default function PathBuilderForm({ initial, pathId: initialPathId }: { initial: LearningPathDetail | null; pathId: string | null }) {
  const t = useTranslations("adminPaths");
  const tv = useTranslations("adminPaths.builder.validation");
  const locale = useLocale();
  const router = useRouter();
  const [isPending, startTransition] = useTransition();
  const [error, setError] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>("details");
  // Problems are named once the editor has tried to save or go on, not while
  // the form is still empty.
  const [tried, setTried] = useState(false);
  const [isUploading, setIsUploading] = useState(false);

  // The row id survives an autosave that first creates the draft.
  const [pathId, setPathId] = useState<string | null>(initialPathId);
  const [draft, setDraft] = useState<PathDraft>(() => draftOf(initial));
  const patch = (next: Partial<PathDraft>) => setDraft((prev) => ({ ...prev, ...next }));
  const setModules = (update: (modules: PathDraft["modules"]) => PathDraft["modules"]) => setDraft((prev) => ({ ...prev, modules: update(prev.modules) }));

  const slug = initial?.slug ?? (draft.title.trim() ? slugify(draft.title) : "");
  const checks = useMemo(() => checkPath(draft), [draft]);

  const snapshot = useMemo(() => snapshotOf(draft), [draft]);
  const [savedSnapshot, setSavedSnapshot] = useState(snapshot);
  const dirty = snapshot !== savedSnapshot;
  useDirtyGuard(dirty);

  // ── Autosave: existing drafts only; it never changes a published path ──
  const [saveState, setSaveState] = useState<"idle" | "saving" | "saved" | "error">("idle");
  const latest = useRef(draft);
  useEffect(() => { latest.current = draft; });
  const autosaves = Boolean(pathId) && draft.status === "draft" && dirty && checks.errors.length === 0 && !isPending;
  useEffect(() => {
    if (!autosaves || !pathId) return;
    const timer = setTimeout(async () => {
      setSaveState("saving");
      const res = await savePath(pathId, { ...inputOf(latest.current), status: "draft" });
      if ("error" in res) { setSaveState("error"); return; }
      setSavedSnapshot(snapshot);
      setSaveState("saved");
    }, 1500);
    return () => clearTimeout(timer);
  }, [snapshot, pathId, autosaves]);

  function goTo(next: Stage) {
    setStage(next);
    document.querySelector(".adm-main")?.scrollTo({ top: 0 });
  }
  const message = (issue: PathIssue) => tv(issue.key, issue.values);

  function persist(status: LearningPathStatus) {
    setError(null);
    setTried(true);
    const issue = checkPath({ ...draft, status }).errors[0];
    if (issue) {
      setError(message(issue));
      goTo(issue.stage);
      focusFirstInvalidAfterPaint(() => document.querySelector<HTMLElement>(".af-shell"));
      return;
    }
    startTransition(async () => {
      setSaveState("saving");
      const res = await savePath(pathId, {
        ...inputOf(draft),
        status,
        scheduled_at: status === "scheduled" ? fromTimeInput(draft.scheduledAt) : null,
        featured: draft.featured,
      });
      if ("error" in res) { setError(res.error); setSaveState("error"); return; }
      setPathId(res.id);
      const saved = { ...draft, status };
      setDraft(saved);
      setSavedSnapshot(snapshotOf(saved));
      setSaveState("saved");
      router.push("/admin/paths");
      router.refresh();
    });
  }

  const busy = isPending || isUploading;
  const next = STAGES[STAGES.indexOf(stage) + 1];
  const saveLabel =
    draft.status === "draft" ? t("builder.saveDraft")
      : draft.status === initial?.status || draft.status === "archived" ? t("builder.saveChanges")
        : draft.status === "scheduled" ? t("scheduleDialog.confirm") : t("builder.publish");

  return (
    <FormShell
      backHref="/admin/paths"
      backLabel={t("title")}
      title={initial ? t("builder.editTitle") : t("builder.newTitle")}
      twoTone
      description={initial?.updated_at ? t("builder.lastChanged", { date: day(initial.updated_at, locale) }) : t("builder.newSubtitle")}
      contentKey={stage}
      headerActions={
        <Steps
          label={t("builder.stagesLabel")}
          active={stage}
          onSelect={(key) => goTo(key as Stage)}
          steps={STAGES.map((key) => ({
            key,
            label: t(`builder.stages.${key}`),
            state: checks.errors.some((issue) => issue.stage === key) ? (tried ? "error" : undefined) : key === "publish" ? undefined : "done",
          }))}
        />
      }
      context={<PathSummary draft={draft} checks={checks} onPatch={patch} onUploading={setIsUploading} onError={setError} />}
      actions={
        <StickyActionBar
          status={
            <SaveStatus
              state={saveState === "saving" ? "saving" : saveState === "error" ? "error" : dirty ? "dirty" : "idle"}
              labels={{
                idle: saveState === "saved" ? t("builder.saved") : initial ? t(`tabs.${initial.status}`) : t("builder.notSaved"),
                dirty: t("builder.unsaved"),
                saving: t("builder.saving"),
                error: t("builder.saveError"),
                savedAgo: () => t("builder.saved"),
              }}
            />
          }
        >
          <button type="button" onClick={() => router.push("/admin/paths")} className={`${BTN_QUIET} max-sm:hidden`}>
            {t("builder.cancel")}
          </button>
          {next && (
            <button type="button" onClick={() => persist(draft.status)} disabled={busy} className={BTN_SECONDARY}>
              {isPending ? <ButtonBusy label={t("builder.saving")} /> : saveLabel}
            </button>
          )}
          {next ? (
            <button type="button" onClick={() => goTo(next)} className={BTN_PRIMARY}>
              {t(`builder.next.${next}`)} <ArrowRight className="h-4 w-4" aria-hidden="true" />
            </button>
          ) : (
            <button type="button" onClick={() => persist(draft.status)} disabled={busy} className={BTN_PRIMARY}>
              {isPending ? <ButtonBusy label={t("builder.saving")} /> : isUploading ? <ButtonBusy label={t("builder.uploadingCover")} /> : saveLabel}
            </button>
          )}
        </StickyActionBar>
      }
    >
      {error && <div role="alert" className="af-note af-note--bad mb-6">{error}</div>}

      {stage === "details" && <PathDetailsFields draft={draft} slug={slug} onPatch={patch} errors={tried ? checks.errors.map((issue) => issue.key) : []} message={(key) => tv(key)} />}
      {stage === "curriculum" && <PathModules modules={draft.modules} onChange={setModules} tried={tried} />}
      {stage === "publish" && (
        <PathPublishFields
          draft={draft}
          slug={slug}
          checks={checks}
          tried={tried}
          message={message}
          onPatch={patch}
          onGoTo={goTo}
          onUploading={setIsUploading}
          onError={setError}
        />
      )}
    </FormShell>
  );
}
