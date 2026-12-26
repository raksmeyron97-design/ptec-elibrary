"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { Link } from "@/i18n/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ChevronDown, Circle, CheckCircle2, PlayCircle, ExternalLink } from "lucide-react";
import type { LearningPathDetail } from "@/app/actions/learning-paths";
import { enrollInPath, setStepComplete } from "@/app/actions/learning-paths";
import { progressPercent } from "@/lib/learning-paths/format";
import { LangText } from "@/components/ui/core/LangText";
import { formatDuration } from "./format-duration";
import { RESOURCE_TYPE_KEY } from "./resource-types";

/** Anchor id for a module, so `#module-3` in a shared link lands open on it. */
function moduleAnchor(index: number): string {
  return `module-${index + 1}`;
}

type FlatStep = LearningPathDetail["modules"][number]["steps"][number] & { moduleId: string; globalIndex: number };

/**
 * The interactive half of a path page: the sticky progress panel, the
 * curriculum accordion and the phone action bar, which all read one set of
 * completed steps.
 *
 * Layout is one grid. From `lg` the server-rendered `intro` and the
 * curriculum share the left eight columns and the panel spans both rows on
 * the right, so it can stay pinned for the whole page. Below `lg` the order
 * is intro → progress → curriculum, and the primary action moves to a bar
 * fixed above the tab bar.
 */
export default function PathExperience({
  path,
  initialCompletedStepIds,
  initialEnrolled,
  isLoggedIn,
  intro,
  details,
}: {
  path: LearningPathDetail;
  initialCompletedStepIds: string[];
  initialEnrolled: boolean;
  isLoggedIn: boolean;
  /** Server-rendered header, key facts, outcomes and audience. */
  intro: ReactNode;
  /** Server-rendered definition list for the panel (level, language, subject, format). */
  details: ReactNode;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [completed, setCompleted] = useState<Set<string>>(() => new Set(initialCompletedStepIds));
  const [enrolled, setEnrolled] = useState(initialEnrolled);
  const [announce, setAnnounce] = useState("");

  // Flatten steps in curriculum order for current/next logic.
  const flatSteps = useMemo<FlatStep[]>(() => {
    let idx = 0;
    return path.modules.flatMap((m) => m.steps.map((s) => ({ ...s, moduleId: m.id, globalIndex: idx++ })));
  }, [path.modules]);

  const completedCount = flatSteps.filter((s) => completed.has(s.id)).length;
  const pct = progressPercent(completedCount, flatSteps.length);
  const isComplete = flatSteps.length > 0 && completedCount === flatSteps.length;
  const started = completedCount > 0;

  // "Current" step = first uncompleted step in order.
  const currentStep = useMemo(() => flatSteps.find((s) => !completed.has(s.id)) ?? null, [flatSteps, completed]);

  // Accordion open-state: open the module holding the current step by default.
  const [openModules, setOpenModules] = useState<Set<string>>(() => {
    const done = new Set(initialCompletedStepIds);
    let currentModuleId: string | undefined;
    outer: for (const m of path.modules) {
      for (const s of m.steps) {
        if (!done.has(s.id)) {
          currentModuleId = m.id;
          break outer;
        }
      }
    }
    const target = currentModuleId ?? path.modules[0]?.id;
    return target ? new Set([target]) : new Set();
  });

  // A shared `#module-N` link opens that module too. Read once on mount —
  // the hash is not available during the server render, and it must not
  // override the "current step" default on an ordinary visit.
  useEffect(() => {
    const m = /^#module-(\d+)$/.exec(window.location.hash);
    if (!m) return;
    const index = Number(m[1]) - 1;
    const mod = path.modules[index];
    if (!mod) return;
    // Deferred a frame: the browser is the external system here (its hash),
    // and opening + scrolling after paint keeps the first render untouched.
    const frame = requestAnimationFrame(() => {
      setOpenModules((prev) => new Set(prev).add(mod.id));
      requestAnimationFrame(() => document.getElementById(moduleAnchor(index))?.scrollIntoView({ block: "start" }));
    });
    return () => cancelAnimationFrame(frame);
  }, [path.modules]);

  const toggleModule = useCallback((id: string) => {
    setOpenModules((prev) => {
      const next = new Set(prev);
      if (next.has(id)) next.delete(id);
      else next.add(id);
      return next;
    });
  }, []);

  const allOpen = openModules.size >= path.modules.length;
  const toggleAll = useCallback(() => {
    setOpenModules(allOpen ? new Set() : new Set(path.modules.map((m) => m.id)));
  }, [allOpen, path.modules]);

  const stepRefs = useRef<Map<string, HTMLLIElement>>(new Map());

  const scrollToStep = useCallback((step: FlatStep) => {
    setOpenModules((prev) => new Set(prev).add(step.moduleId));
    // Wait a frame for the module to expand before scrolling.
    requestAnimationFrame(() => {
      stepRefs.current.get(step.id)?.scrollIntoView({ behavior: "smooth", block: "center" });
    });
  }, []);

  // Auth routes are not locale-routed; the callback returns to this page in
  // the reader's own language.
  const loginHref = `/auth/login?callbackUrl=${encodeURIComponent(
    `${locale === "km" ? "/km" : ""}/paths/${path.slug}`,
  )}`;

  function requireAuth(): boolean {
    if (!isLoggedIn) {
      router.push(loginHref);
      return false;
    }
    return true;
  }

  function enroll() {
    if (enrolled) return;
    setEnrolled(true);
    startTransition(async () => {
      const res = await enrollInPath(path.id);
      if ("error" in res) setEnrolled(false);
    });
  }

  function toggleStep(stepId: string) {
    if (!requireAuth()) return;
    const next = !completed.has(stepId);
    setCompleted((prev) => {
      const s = new Set(prev);
      if (next) s.add(stepId);
      else s.delete(stepId);
      return s;
    });
    // Completing a step enrols server-side too; mirror that locally.
    if (!enrolled) setEnrolled(true);
    setAnnounce(next ? t("markComplete") : t("markIncomplete"));
    startTransition(async () => {
      const res = await setStepComplete(stepId, path.id, next);
      if ("error" in res) {
        // Roll back the optimistic toggle on failure.
        setCompleted((prev) => {
          const s = new Set(prev);
          if (next) s.delete(stepId);
          else s.add(stepId);
          return s;
        });
        setAnnounce("");
      }
    });
  }

  function handlePrimary() {
    if (!requireAuth()) return;
    enroll();
    const target = currentStep ?? flatSteps[0];
    if (target) scrollToStep(target);
  }

  function handleSave() {
    if (!requireAuth()) return;
    enroll();
    setAnnounce(t("savedToMyPaths"));
  }

  const primaryLabel = isComplete
    ? t("reviewPath")
    : started && currentStep?.resource_title
      ? t("continueWith", { step: currentStep.resource_title })
      : started
        ? t("resumeCta")
        : t("startLearning");
  const stepsText = t("stepsOf", { done: completedCount, total: flatSteps.length });
  const hasSteps = flatSteps.length > 0;

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      <div className="grid grid-cols-1 gap-y-10 lg:grid-cols-12 lg:gap-x-14 lg:gap-y-0">
        <div className="min-w-0 lg:col-span-8">{intro}</div>

        {/* ── Panel ── plain stacked content: no card, border or cover. */}
        <aside
          aria-label={t("pathActions")}
          className="min-w-0 lg:col-span-4 lg:col-start-9 lg:row-span-2 lg:row-start-1"
        >
          <div className="lg:sticky lg:top-24">
            <div className="flex items-baseline justify-between gap-4">
              <h2 className="text-label text-text-heading">{t("yourProgress")}</h2>
              {isLoggedIn && hasSteps && (
                <span className="text-small tabular-nums text-text-muted">{stepsText}</span>
              )}
            </div>
            {isLoggedIn ? (
              hasSteps && (
                <div
                  role="progressbar"
                  aria-valuenow={completedCount}
                  aria-valuemin={0}
                  aria-valuemax={flatSteps.length}
                  aria-valuetext={t("progressComplete", { completed: completedCount, total: flatSteps.length })}
                  aria-label={t("yourProgress")}
                  className="mt-3 h-1.5 w-full overflow-hidden rounded-full bg-paper"
                >
                  <div
                    className={`h-full rounded-full transition-[width] duration-300 ${isComplete ? "bg-success" : "bg-brand"}`}
                    style={{ width: `${pct}%` }}
                  />
                </div>
              )
            ) : (
              <p className="mt-2 text-small text-text-muted">
                {t.rich("signInToSave", {
                  link: (chunks) => (
                    <a href={loginHref} className="focus-field rounded-md font-medium text-brand underline-offset-4 hover:underline">
                      {chunks}
                    </a>
                  ),
                })}
              </p>
            )}

            {hasSteps && (
              <div className="mt-6 hidden flex-col gap-2 lg:flex">
                <button
                  type="button"
                  onClick={handlePrimary}
                  className="focus-field flex min-h-11 w-full items-center justify-center rounded-md bg-brand px-4 text-label text-brand-contrast transition-colors duration-150 hover:bg-brand-hover"
                >
                  <LangText text={primaryLabel} locale={locale} className="line-clamp-2 text-center" />
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={enrolled}
                  className="focus-field min-h-11 rounded-md px-4 text-label text-brand transition-colors duration-150 hover:underline disabled:cursor-default disabled:text-text-muted disabled:no-underline"
                >
                  {enrolled ? t("savedToMyPaths") : t("saveToMyPaths")}
                </button>
              </div>
            )}

            <div className="mt-6 hidden lg:block">{details}</div>
          </div>
        </aside>

        {/* ── Curriculum ── */}
        <section
          aria-labelledby="curriculum-heading"
          className="min-w-0 lg:col-span-8 lg:col-start-1 lg:row-start-2 lg:mt-12"
        >
          <div className="mb-5 flex items-start justify-between gap-4">
            <div>
              <h2 id="curriculum-heading" className="text-h2 font-semibold text-text-heading">
                {t("curriculumHeading")}
              </h2>
              <p className="mt-1 text-body-md text-text-muted">{t("curriculumSubtitle")}</p>
            </div>
            {path.modules.length > 1 && (
              <button
                type="button"
                onClick={toggleAll}
                aria-expanded={allOpen}
                className="focus-field min-h-11 shrink-0 rounded-md px-2 text-small font-medium text-brand hover:underline"
              >
                {allOpen ? t("collapseAll") : t("expandAll")}
              </button>
            )}
          </div>

          {path.modules.length === 0 ? (
            <p className="rounded-card border border-divider px-5 py-10 text-center text-body-md text-text-muted">
              {t("noContent")}
            </p>
          ) : (
            <div className="divide-y divide-divider overflow-hidden rounded-card border border-divider bg-bg-surface">
              {path.modules.map((mod, mi) => (
                <ModuleRow
                  key={mod.id}
                  mod={mod}
                  index={mi}
                  isOpen={openModules.has(mod.id)}
                  onToggle={toggleModule}
                  completed={completed}
                  currentStepId={currentStep?.id ?? null}
                  onToggleStep={toggleStep}
                  stepRefs={stepRefs}
                />
              ))}
            </div>
          )}
        </section>
      </div>

      {/* ── Phone action bar ── fixed above the tab bar, whose clearance
          already carries the safe-area inset. The page reserves room for it
          (`pb-24` on the page container). */}
      {hasSteps && (
        <div className="above-tabbar above-tabbar--flush fixed inset-x-0 bottom-[var(--ptec-mobile-nav-clearance)] z-30 border-t border-divider bg-bg-surface px-5 py-3 lg:hidden print:hidden">
          <div className="mx-auto flex max-w-xl items-center gap-3">
            <button
              type="button"
              onClick={handleSave}
              disabled={enrolled}
              className="focus-field min-h-11 shrink-0 rounded-md px-3 text-label text-brand disabled:text-text-muted"
            >
              {enrolled ? t("savedShort") : t("saveShort")}
            </button>
            <button
              type="button"
              onClick={handlePrimary}
              className="focus-field flex min-h-11 min-w-0 flex-1 items-center justify-center rounded-md bg-brand px-4 text-label text-brand-contrast transition-colors duration-150 hover:bg-brand-hover"
            >
              <LangText text={primaryLabel} locale={locale} className="truncate" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function ModuleRow({
  mod,
  index,
  isOpen,
  onToggle,
  completed,
  currentStepId,
  onToggleStep,
  stepRefs,
}: {
  mod: LearningPathDetail["modules"][number];
  index: number;
  isOpen: boolean;
  onToggle: (id: string) => void;
  completed: Set<string>;
  currentStepId: string | null;
  onToggleStep: (id: string) => void;
  stepRefs: RefObject<Map<string, HTMLLIElement>>;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();

  const moduleTitle = (locale === "km" && mod.title_km) || mod.title;
  const moduleDesc = (locale === "km" && mod.description_km) || mod.description;
  const modDone = mod.steps.filter((s) => completed.has(s.id)).length;
  const panelId = `module-panel-${mod.id}`;
  const modDuration = formatDuration(
    mod.steps.reduce((sum, s) => sum + (s.est_minutes ?? 0), 0),
    t,
  );
  const number = String(index + 1).padStart(2, "0");

  return (
    <section id={moduleAnchor(index)} className="scroll-mt-24">
      <h3>
        <button
          type="button"
          onClick={() => onToggle(mod.id)}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className="focus-field flex w-full items-start gap-4 px-5 py-4 text-left transition-colors duration-150 hover:bg-paper"
        >
          <span className="w-6 shrink-0 text-body-md tabular-nums text-text-muted" aria-hidden="true">
            {number}
          </span>
          <span className="min-w-0 flex-1">
            <span className="sr-only">{t("moduleLabel", { index: index + 1 })}: </span>
            <LangText text={moduleTitle} locale={locale} className="block text-body-md font-medium text-text-heading" />
            <span className="mt-1 block text-small text-text-muted">
              {t("steps", { count: mod.steps.length })}
              {modDuration && ` · ${modDuration}`}
            </span>
          </span>
          <span
            className="shrink-0 text-small tabular-nums text-text-muted"
            aria-label={t("progressComplete", { completed: modDone, total: mod.steps.length })}
          >
            {modDone} / {mod.steps.length}
          </span>
          <ChevronDown
            className={`mt-0.5 size-5 shrink-0 text-text-muted transition-transform duration-150 ${isOpen ? "rotate-180" : ""}`}
            aria-hidden="true"
          />
        </button>
      </h3>

      {isOpen && (
        <div id={panelId} className="border-t border-divider">
          {moduleDesc && (
            <div className="flex gap-4 px-5 pt-4">
              <span className="w-6 shrink-0" aria-hidden="true" />
              <LangText as="p" text={moduleDesc} locale={locale} className="text-small text-text-body" />
            </div>
          )}
          <ol className="divide-y divide-divider">
            {mod.steps.map((step) => (
              <StepRow
                key={step.id}
                step={step}
                isDone={completed.has(step.id)}
                isCurrent={currentStepId === step.id}
                onToggle={onToggleStep}
                registerRef={(el) => {
                  if (el) stepRefs.current.set(step.id, el);
                  else stepRefs.current.delete(step.id);
                }}
              />
            ))}
          </ol>
        </div>
      )}
    </section>
  );
}

function StepRow({
  step,
  isDone,
  isCurrent,
  onToggle,
  registerRef,
}: {
  step: LearningPathDetail["modules"][number]["steps"][number];
  isDone: boolean;
  isCurrent: boolean;
  onToggle: (id: string) => void;
  registerRef: (el: HTMLLIElement | null) => void;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();

  const stepTitle = step.resource_title ?? "—";
  const instruction = (locale === "km" && step.instruction_km) || step.instruction;
  const duration = formatDuration(step.est_minutes, t);
  const isExternal = step.resource_type === "external";
  const linkable = !!step.url && !step.missing;
  const meta = [
    t(RESOURCE_TYPE_KEY[step.resource_type]),
    duration,
    step.is_required ? t("requiredLabel") : t("optionalLabel"),
  ]
    .filter(Boolean)
    .join(" · ");
  const action = isDone ? t("cardReview") : isCurrent ? t("cardContinue") : t("openStep");

  const StatusIcon = isDone ? CheckCircle2 : isCurrent ? PlayCircle : Circle;
  const statusColor = isDone ? "text-success" : isCurrent ? "text-brand" : "text-text-muted";

  /* The whole row is the link (a stretched `after:` on the title anchor);
     the status toggle sits above it with z-10 inside a 44px hit area. */
  return (
    <li
      ref={registerRef}
      className={`relative flex items-start gap-4 px-5 py-4 ${isCurrent ? "bg-info-soft" : ""} ${
        linkable ? "transition-colors duration-150 hover:bg-paper" : ""
      }`}
    >
      <span className="w-6 shrink-0" aria-hidden="true" />
      <button
        type="button"
        onClick={() => onToggle(step.id)}
        aria-pressed={isDone}
        aria-label={isDone ? t("markNotDone", { title: stepTitle }) : t("markDone", { title: stepTitle })}
        className="focus-field relative z-10 -m-2.5 grid size-11 shrink-0 place-items-center rounded-md"
      >
        <StatusIcon className={`size-5 ${statusColor}`} aria-hidden="true" />
      </button>

      <div className="min-w-0 flex-1">
        {linkable ? (
          <h4>
            <Link
              href={step.url!}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className="focus-field rounded-md text-body-md font-medium text-text-heading after:absolute after:inset-0 hover:text-brand"
            >
              <LangText text={stepTitle} locale={locale} />
              {isExternal && (
                <ExternalLink
                  className="ml-1 inline size-4 align-[-2px] text-text-muted"
                  aria-label={t("opensInNewTab")}
                />
              )}
            </Link>
          </h4>
        ) : (
          <h4 className="text-body-md font-medium text-text-muted">
            <LangText text={stepTitle} locale={locale} />
          </h4>
        )}

        <p className="mt-1 text-small text-text-muted">
          {meta}
          {step.missing && ` · ${t("unavailableResource")}`}
        </p>

        {instruction && (
          <p className="mt-2 text-small text-text-body">
            <span className="font-medium text-text-heading">{t("rationaleLabel")}</span>{" "}
            <LangText text={instruction} locale={locale} />
          </p>
        )}
      </div>

      {linkable && (
        <span className="shrink-0 self-center text-small font-medium text-brand" aria-hidden="true">
          {action}
        </span>
      )}
    </li>
  );
}
