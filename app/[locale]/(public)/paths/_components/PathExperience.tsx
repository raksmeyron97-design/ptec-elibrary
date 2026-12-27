"use client";

import { useCallback, useEffect, useMemo, useRef, useState, useTransition, type ReactNode, type RefObject } from "react";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowRight, Bookmark, BookOpen, ChevronDown, ExternalLink } from "lucide-react";
import type { LearningPathDetail, LearningPathModule, LearningPathStep } from "@/app/actions/learning-paths";
import { enrollInPath, setStepComplete } from "@/app/actions/learning-paths";
import { Link } from "@/i18n/navigation";
import SmartBookCover from "@/components/ui/books/SmartBookCover";
import DrawnTick from "@/components/ui/core/DrawnTick";
import { LangText } from "@/components/ui/core/LangText";
import { progressPercent } from "@/lib/learning-paths/format";
import { deriveTrack, type PathGradeBand } from "@/lib/learning-paths/taxonomy";
import { parseModuleTitle, stepNote } from "@/lib/learning-paths/titles";
import { localizeDigits } from "@/lib/reader/page-input";
import { formatDuration } from "./format-duration";
import { RESOURCE_TYPE_KEY } from "./resource-types";

const PRIMARY =
  "lp-cta focus-field flex min-h-12 items-center justify-center gap-2 rounded-[10px] bg-brand px-5 text-[16px] font-semibold text-brand-contrast transition-[background-color,scale] duration-200 hover:bg-brand-hover active:scale-[0.98]";

/** Anchor id for a module, so `#module-3` in a shared link lands open on it. */
const moduleAnchor = (index: number) => `module-${index + 1}`;

/** The book cover of a step, or a generated one. Decorative: the title is beside it. */
function StepCover({ step, className }: { step: LearningPathStep; className: string }) {
  return (
    <span
      aria-hidden="true"
      className={`relative block aspect-[1/1.414] shrink-0 overflow-hidden rounded-l-[2px] rounded-r-[5px] shadow-[0_6px_12px_-6px_rgb(14_27_63/0.45)] ring-1 ring-black/10 ${className}`}
    >
      <SmartBookCover coverUrl={step.coverUrl} title={step.resource_title ?? ""} variant="thumbnail" sizes="64px" />
    </span>
  );
}

/**
 * The interactive half of a path page. The hero's progress card, the menu on
 * the left, the curriculum and the phone's action bar all read one set of
 * completed steps, so ticking a step moves every one of them together.
 *
 * The text around them is server-rendered and handed in: `hero` (trail, H1,
 * description, facts) and `overview` (outcomes, audience, prerequisites).
 */
export default function PathExperience({
  path,
  initialCompletedStepIds,
  initialEnrolled,
  isLoggedIn,
  trail,
  hero,
  overview,
  details,
}: {
  path: LearningPathDetail;
  initialCompletedStepIds: string[];
  initialEnrolled: boolean;
  isLoggedIn: boolean;
  trail: ReactNode;
  hero: ReactNode;
  overview: ReactNode;
  /** Definition list under the menu (level, language, subject, format). */
  details: ReactNode;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();
  const router = useRouter();
  const [, startTransition] = useTransition();

  const [completed, setCompleted] = useState<Set<string>>(() => new Set(initialCompletedStepIds));
  const [enrolled, setEnrolled] = useState(initialEnrolled);
  const [announce, setAnnounce] = useState("");
  /** The step ticked just now: the only one whose tick is drawn. */
  const [justDone, setJustDone] = useState<string | null>(null);

  const steps = useMemo(() => path.modules.flatMap((m) => m.steps.map((s) => ({ ...s, moduleId: m.id }))), [path.modules]);
  const total = steps.length;
  const doneCount = steps.filter((s) => completed.has(s.id)).length;
  const isComplete = total > 0 && doneCount === total;
  /** The first step not done yet. */
  const current = steps.find((s) => !completed.has(s.id)) ?? null;
  const shown = current ?? steps[0] ?? null;

  // The module holding the current step starts open.
  const [openModules, setOpenModules] = useState<Set<string>>(() => {
    const id = current?.moduleId ?? path.modules[0]?.id;
    return id ? new Set([id]) : new Set();
  });
  const openModule = useCallback((id: string) => setOpenModules((prev) => new Set(prev).add(id)), []);

  // A shared `#module-N` link opens that module too. Read once on mount —
  // the hash is not available during the server render, and it must not
  // override the "current step" default on an ordinary visit.
  useEffect(() => {
    const m = /^#module-(\d+)$/.exec(window.location.hash);
    const index = m ? Number(m[1]) - 1 : -1;
    const mod = path.modules[index];
    if (!mod) return;
    // Deferred a frame: the browser is the external system here (its hash),
    // and opening + scrolling after paint keeps the first render untouched.
    const frame = requestAnimationFrame(() => {
      openModule(mod.id);
      requestAnimationFrame(() => document.getElementById(moduleAnchor(index))?.scrollIntoView({ block: "start" }));
    });
    return () => cancelAnimationFrame(frame);
  }, [path.modules, openModule]);

  const toggleModule = useCallback((id: string) => {
    setOpenModules((prev) => {
      const next = new Set(prev);
      if (!next.delete(id)) next.add(id);
      return next;
    });
  }, []);
  const allOpen = openModules.size >= path.modules.length;

  // The phone's action bar is for while the hero's own button is out of sight
  // and the curriculum is still on screen; past it, it would only cover the
  // sections below and the footer.
  const primaryRef = useRef<HTMLButtonElement>(null);
  const bodyRef = useRef<HTMLDivElement>(null);
  const [barShown, setBarShown] = useState(false);
  useEffect(() => {
    const button = primaryRef.current;
    const body = bodyRef.current;
    if (!button || !body) return;
    const seen = { button: true, body: false };
    const observer = new IntersectionObserver((entries) => {
      for (const e of entries) seen[e.target === button ? "button" : "body"] = e.isIntersecting;
      setBarShown(!seen.button && seen.body);
    });
    observer.observe(button);
    observer.observe(body);
    return () => observer.disconnect();
  }, []);

  const stepRefs = useRef<Map<string, HTMLLIElement>>(new Map());

  // Auth routes are not locale-routed; the callback returns to this page in
  // the reader's own language.
  const loginHref = `/auth/login?callbackUrl=${encodeURIComponent(`${locale === "km" ? "/km" : ""}/paths/${path.slug}`)}`;

  function requireAuth(): boolean {
    if (!isLoggedIn) router.push(loginHref);
    return isLoggedIn;
  }

  function enroll() {
    if (enrolled) return;
    setEnrolled(true);
    startTransition(async () => {
      const res = await enrollInPath(path.id);
      if ("error" in res) setEnrolled(false);
    });
  }

  function markStep(stepId: string, done: boolean) {
    setCompleted((prev) => {
      const next = new Set(prev);
      if (done) next.add(stepId);
      else next.delete(stepId);
      return next;
    });
  }

  function toggleStep(stepId: string) {
    if (!requireAuth()) return;
    const done = !completed.has(stepId);
    const wasEnrolled = enrolled;
    markStep(stepId, done);
    setJustDone(done ? stepId : null);
    // Completing a step enrols server-side too; mirror that locally.
    if (!enrolled) setEnrolled(true);
    setAnnounce(done ? t("markComplete") : t("markIncomplete"));
    startTransition(async () => {
      const res = await setStepComplete(stepId, path.id, done);
      if ("error" in res) {
        // Roll back the optimistic toggle on failure.
        markStep(stepId, !done);
        setJustDone(null);
        setEnrolled(wasEnrolled);
        setAnnounce("");
      }
    });
  }

  function handlePrimary() {
    if (!requireAuth()) return;
    enroll();
    if (!shown) return;
    openModule(shown.moduleId);
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    // Wait a frame for the module to open before scrolling.
    requestAnimationFrame(() => {
      stepRefs.current.get(shown.id)?.scrollIntoView({ behavior: smooth ? "smooth" : "auto", block: "center" });
    });
  }

  function handleSave() {
    if (!requireAuth()) return;
    enroll();
    setAnnounce(t("savedToMyPaths"));
  }

  const primaryLabel = isComplete ? t("reviewPath") : doneCount > 0 ? t("cardContinue") : t("startLearning");
  const stepsText = localizeDigits(t("stepsOf", { done: doneCount, total }), locale);

  const modules = path.modules.map((mod, index) => {
    const title = (locale === "km" && mod.title_km) || mod.title;
    return {
      mod,
      index,
      title: parseModuleTitle(title),
      // The English title is the machine-readable one; the Khmer one is the fallback.
      grade: parseModuleTitle(mod.title).grade ?? parseModuleTitle(mod.title_km ?? "").grade,
      done: mod.steps.filter((s) => completed.has(s.id)).length,
    };
  });
  // The menu groups modules by grade when every one of them names its grade.
  const groups: { grade: PathGradeBand | null; items: typeof modules }[] = [];
  const byGrade = modules.every((m) => m.grade);
  for (const m of modules) {
    const grade = byGrade ? m.grade : null;
    const last = groups.at(-1);
    if (last && last.grade === grade) last.items.push(m);
    else groups.push({ grade, items: [m] });
  }

  return (
    <>
      <p aria-live="polite" className="sr-only">
        {announce}
      </p>

      {/* ── Hero ── */}
      <section aria-labelledby="path-title" className="relative isolate overflow-clip bg-plate text-white">
        <div aria-hidden="true" className="eb-grid absolute inset-0 -z-10" />
        <div aria-hidden="true" className="eb-rule absolute inset-x-0 bottom-0 h-0.5" />
        <div className="page-container pb-8 pt-3 lg:pb-14 lg:pt-7">
          {trail}
          <div className="mt-3 flex flex-col gap-7 lg:mt-9 lg:flex-row lg:items-center lg:justify-between lg:gap-12">
            <div className="min-w-0 lg:max-w-[760px]">{hero}</div>

            {total > 0 && shown && (
              <aside
                aria-label={t("yourProgress")}
                className="eb-in w-full rounded-2xl bg-bg-surface p-5 text-text-heading shadow-[0_30px_60px_-30px_rgb(6_11_26/0.7)] [--eb-d:200ms] sm:p-6 lg:w-[400px] lg:shrink-0"
              >
                <div className="flex items-baseline justify-between gap-4">
                  <h2 className="text-[16px] font-bold">{t("yourProgress")}</h2>
                  <span className="text-label font-medium tabular-nums text-text-muted">{stepsText}</span>
                </div>
                <div
                  role="progressbar"
                  aria-valuenow={doneCount}
                  aria-valuemin={0}
                  aria-valuemax={total}
                  aria-valuetext={t("progressComplete", { completed: doneCount, total })}
                  aria-label={t("yourProgress")}
                  className="mt-3 h-2 overflow-hidden rounded-full bg-divider"
                >
                  <div className="lp-bar h-full rounded-full bg-success" style={{ transform: `translateX(${progressPercent(doneCount, total) - 100}%)` }} />
                </div>

                {/* Keyed by the step, so the next book arrives rather than swaps. */}
                <div key={shown.id} className={`mt-5 flex items-center gap-3.5 ${justDone ? "lp-next" : ""}`}>
                  <StepCover step={shown} className="w-[58px]" />
                  <div className="min-w-0">
                    <p className="text-small font-semibold text-accent-text">
                      {isComplete ? t("completedTitle") : doneCount > 0 ? t("nextStep") : t("firstStep")}
                    </p>
                    <LangText
                      as="p"
                      text={shown.resource_title}
                      locale={locale}
                      className="line-clamp-3 text-[15px] font-bold leading-[1.45] [&:lang(km)]:leading-[1.65]"
                    />
                  </div>
                </div>

                <button ref={primaryRef} type="button" onClick={handlePrimary} className={`mt-[18px] w-full ${PRIMARY}`}>
                  {primaryLabel}
                  <ArrowRight aria-hidden="true" className="lp-row-arrow size-[17px]" />
                </button>
                <button
                  type="button"
                  onClick={handleSave}
                  disabled={enrolled}
                  className="focus-field mt-2.5 flex min-h-[46px] w-full items-center justify-center gap-2 rounded-[10px] border border-border-strong bg-bg-surface px-4 text-[15px] font-semibold text-brand transition-colors hover:border-brand hover:bg-paper disabled:cursor-default disabled:border-divider disabled:text-text-muted disabled:hover:bg-bg-surface"
                >
                  <Bookmark aria-hidden="true" className={`size-4 ${enrolled ? "fill-current" : ""}`} />
                  {enrolled ? t("savedToMyPaths") : t("saveToMyPaths")}
                </button>
                {!isLoggedIn && (
                  <p className="mt-3.5 text-center text-label font-normal text-text-muted">
                    {t.rich("signInToSave", {
                      link: (chunks) => (
                        <a href={loginHref} className="focus-field rounded-md font-semibold text-brand underline underline-offset-[3px]">
                          {chunks}
                        </a>
                      ),
                    })}
                  </p>
                )}
              </aside>
            )}
          </div>
        </div>
      </section>

      <div ref={bodyRef} className="page-container grid gap-16 pb-12 pt-9 lg:grid-cols-[270px_minmax(0,1fr)] lg:pb-[72px] lg:pt-[60px]">
        {/* ── Menu ── */}
        <aside aria-label={t("onThisPage")} className="hidden lg:block">
          <div className="sticky top-24 max-h-[calc(100dvh-7rem)] overflow-y-auto overscroll-contain px-1 [scrollbar-width:thin]">
            <h2 className="mb-2 text-[16px] font-bold text-brand">{t("onThisPage")}</h2>
            <nav aria-label={t("onThisPage")}>
              {path.outcomes.length > 0 && (
                <div className="border-t border-divider py-1.5">
                  <MenuLink href="#outcomes-heading">{t("outcomesHeading")}</MenuLink>
                </div>
              )}
              {groups.map(({ grade, items }) => (
                <div key={items[0].mod.id} className="border-t border-divider py-3">
                  <p className="text-label font-bold text-accent-text">{grade ? t(`grade.${grade}`) : t("curriculumHeading")}</p>
                  <ul role="list">
                    {items.map(({ mod, index, title, done }) => (
                      <li key={mod.id}>
                        <MenuLink href={`#${moduleAnchor(index)}`} onClick={() => openModule(mod.id)}>
                          <LangText text={title.text} locale={locale} className="min-w-0 flex-1" />
                          <Count done={done} total={mod.steps.length} locale={locale} label={t("progressComplete", { completed: done, total: mod.steps.length })} />
                        </MenuLink>
                      </li>
                    ))}
                  </ul>
                </div>
              ))}
            </nav>
            <div className="border-t border-divider pt-4">{details}</div>
          </div>
        </aside>

        <div className="min-w-0">
          {overview}

          {/* ── Curriculum ── */}
          <section aria-labelledby="curriculum-heading" className="mt-10 first:mt-0 lg:mt-14">
            <div className="mb-[18px] flex items-end justify-between gap-3">
              <div>
                <h2 id="curriculum-heading" className="scroll-mt-24 font-record text-[28px] font-bold leading-[1.2] text-brand lg:text-[32px] [&:lang(km)]:leading-[1.55]">
                  {t("curriculumHeading")}
                </h2>
                <p className="mt-1.5 text-[16px] leading-[1.65] text-text-body">{t("curriculumSubtitle")}</p>
              </div>
              {path.modules.length > 1 && (
                <button
                  type="button"
                  onClick={() => setOpenModules(allOpen ? new Set() : new Set(path.modules.map((m) => m.id)))}
                  aria-expanded={allOpen}
                  className="focus-field min-h-11 shrink-0 rounded-md px-1 text-label text-brand hover:underline"
                >
                  {allOpen ? t("collapseAll") : t("expandAll")}
                </button>
              )}
            </div>

            {path.modules.length === 0 ? (
              <p className="border-y border-divider px-5 py-10 text-center text-body-md text-text-muted">{t("noContent")}</p>
            ) : (
              <div className="divide-y divide-divider overflow-clip rounded-[14px] border border-divider bg-bg-surface">
                {modules.map(({ mod, index, title, grade, done }) => (
                  <ModuleRow
                    key={mod.id}
                    mod={mod}
                    index={index}
                    title={title.text}
                    gradeLabel={title.gradeRemoved && title.grade ? t(`grade.${title.grade}`) : null}
                    grade={grade}
                    doneCount={done}
                    isOpen={openModules.has(mod.id)}
                    onToggle={toggleModule}
                    completed={completed}
                    currentStepId={current?.id ?? null}
                    justDone={justDone}
                    onToggleStep={toggleStep}
                    stepRefs={stepRefs}
                  />
                ))}
              </div>
            )}
          </section>
        </div>
      </div>

      {/* ── Phone action bar ── fixed above the tab bar, whose clearance
          already carries the safe-area inset. */}
      {total > 0 && (
        <div
          className={`above-tabbar above-tabbar--flush ${barShown ? "" : "invisible opacity-0"} fixed inset-x-0 bottom-[var(--ptec-mobile-nav-clearance)] z-30 border-t border-divider bg-bg-surface px-5 py-3 lg:hidden print:hidden`}
        >
          <div className="mx-auto flex max-w-xl items-center gap-3.5">
            <span className="shrink-0 text-label tabular-nums text-text-heading">{stepsText}</span>
            <button type="button" onClick={handlePrimary} className={`min-w-0 flex-1 ${PRIMARY}`}>
              <span className="truncate">{primaryLabel}</span>
              <ArrowRight aria-hidden="true" className="lp-row-arrow size-4 shrink-0" />
            </button>
          </div>
        </div>
      )}
    </>
  );
}

function MenuLink({ href, onClick, children }: { href: string; onClick?: () => void; children: ReactNode }) {
  return (
    <a
      href={href}
      onClick={onClick}
      className="focus-field -mx-1 flex min-h-11 items-center gap-2.5 rounded-lg px-1 py-1.5 text-label font-medium text-text-heading transition-colors hover:bg-surface-brand-soft hover:text-brand"
    >
      {children}
    </a>
  );
}

function Count({ done, total, locale, label }: { done: number; total: number; locale: string; label: string }) {
  return (
    <span className={`shrink-0 text-label tabular-nums ${total > 0 && done === total ? "text-success" : "font-medium text-text-muted"}`}>
      <span aria-hidden="true">{localizeDigits(`${done} / ${total}`, locale)}</span>
      <span className="sr-only">{label}</span>
    </span>
  );
}

/** ក ខ គ for the reading of grades 1–3, ១ ២ ៣ for their mathematics; the module's number for anything else. */
const GLYPHS: Record<"reading" | "math", Partial<Record<PathGradeBand, string>>> = {
  reading: { g1: "ក", g2: "ខ", g3: "គ" },
  math: { g1: "១", g2: "២", g3: "៣" },
};

function ModuleRow({
  mod,
  index,
  title,
  gradeLabel,
  grade,
  doneCount,
  isOpen,
  onToggle,
  completed,
  currentStepId,
  justDone,
  onToggleStep,
  stepRefs,
}: {
  mod: LearningPathModule;
  index: number;
  title: string;
  gradeLabel: string | null;
  grade: PathGradeBand | null;
  doneCount: number;
  isOpen: boolean;
  onToggle: (id: string) => void;
  completed: Set<string>;
  currentStepId: string | null;
  justDone: string | null;
  onToggleStep: (id: string) => void;
  stepRefs: RefObject<Map<string, HTMLLIElement>>;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();

  const description = (locale === "km" && mod.description_km) || mod.description;
  const duration = formatDuration(mod.steps.reduce((sum, s) => sum + (s.est_minutes ?? 0), 0), t);
  const meta = [t("steps", { count: mod.steps.length }), duration].filter(Boolean).join(" · ");
  const panelId = `module-panel-${mod.id}`;
  const track = deriveTrack({ slug: "", title: mod.title, title_km: mod.title_km });
  const glyph = grade && track && track !== "both" ? GLYPHS[track][grade] : undefined;

  return (
    <section id={moduleAnchor(index)} className="reveal scroll-mt-24">
      <h3>
        <button
          type="button"
          onClick={() => onToggle(mod.id)}
          aria-expanded={isOpen}
          aria-controls={panelId}
          className="focus-field flex w-full items-center gap-3 px-4 py-4 text-left transition-colors duration-200 hover:bg-paper lg:gap-4 lg:px-6"
        >
          <span
            aria-hidden="true"
            lang={glyph ? "km" : undefined}
            className={`flex size-11 shrink-0 items-center justify-center rounded-[10px] text-[20px] font-bold !leading-none ${
              track === "math" ? "bg-gold-100 text-plate" : "bg-blue-700 text-white"
            }`}
          >
            {glyph ?? localizeDigits(index + 1, locale)}
          </span>
          <span className="min-w-0 flex-1">
            <span className="sr-only">{t("moduleLabel", { index: index + 1 })}: </span>
            <span className="block text-[16px] font-semibold leading-[1.45] text-text-heading lg:text-[17px] [&:lang(km)]:leading-[1.7]">
              {gradeLabel && <span className="text-accent-text">{gradeLabel} · </span>}
              <LangText text={title} locale={locale} />
            </span>
            <span className="mt-0.5 block text-label font-normal text-text-muted">{localizeDigits(meta, locale)}</span>
          </span>
          <Count done={doneCount} total={mod.steps.length} locale={locale} label={t("progressComplete", { completed: doneCount, total: mod.steps.length })} />
          <ChevronDown
            aria-hidden="true"
            className={`size-[18px] shrink-0 text-text-muted transition-transform duration-300 motion-reduce:transition-none ${isOpen ? "rotate-180" : ""}`}
          />
        </button>
      </h3>

      <div id={panelId} className="lp-panel" data-open={isOpen || undefined}>
        <div>
          {description && (
            <LangText
              as="p"
              text={description}
              locale={locale}
              className="pb-4 pl-[72px] pr-5 text-[15px] leading-[1.6] text-text-body lg:pl-[84px]"
            />
          )}
          <ol>
            {mod.steps.map((step) => (
              <StepRow
                key={step.id}
                step={step}
                isDone={completed.has(step.id)}
                isCurrent={currentStepId === step.id}
                just={justDone === step.id}
                onToggle={onToggleStep}
                registerRef={(el) => {
                  if (el) stepRefs.current.set(step.id, el);
                  else stepRefs.current.delete(step.id);
                }}
              />
            ))}
          </ol>
        </div>
      </div>
    </section>
  );
}

function StepRow({
  step,
  isDone,
  isCurrent,
  just,
  onToggle,
  registerRef,
}: {
  step: LearningPathStep;
  isDone: boolean;
  isCurrent: boolean;
  just: boolean;
  onToggle: (id: string) => void;
  registerRef: (el: HTMLLIElement | null) => void;
}) {
  const t = useTranslations("paths");
  const locale = useLocale();

  const title = step.resource_title ?? "—";
  const note = stepNote((locale === "km" && step.instruction_km) || step.instruction, title);
  const isExternal = step.resource_type === "external";
  const linkable = !!step.url && !step.missing;
  // A book is what a step normally is, so only another kind is named.
  const meta = [
    step.resource_type === "book" ? null : t(RESOURCE_TYPE_KEY[step.resource_type]),
    formatDuration(step.est_minutes, t),
    step.is_required ? null : t("optionalLabel"),
    step.missing ? t("unavailableResource") : null,
  ]
    .filter(Boolean)
    .join(" · ");

  /* The whole row is the link (a stretched `after:` on the title anchor);
     the tick sits above it with z-10 in its own 44px target. */
  return (
    <li
      ref={registerRef}
      className={`relative flex items-center gap-2.5 border-t border-divider py-3.5 pl-2 pr-4 transition-colors duration-300 lg:gap-3.5 lg:pl-3.5 lg:pr-6 ${
        isCurrent ? "bg-surface-brand-soft" : ""
      } ${linkable ? "group hover:bg-paper" : ""}`}
    >
      <button
        type="button"
        onClick={() => onToggle(step.id)}
        aria-pressed={isDone}
        aria-label={isDone ? t("markNotDone", { title }) : t("markDone", { title })}
        className="focus-field group/tick relative z-10 grid size-11 shrink-0 place-items-center rounded-md"
      >
        <span
          data-just={just || undefined}
          className={`lp-tick grid size-[26px] place-items-center rounded-full border-2 transition-colors duration-200 ${
            isDone ? "border-success bg-success text-bg-surface" : "border-text-muted/60 bg-bg-surface text-transparent group-hover/tick:border-brand"
          }`}
        >
          <DrawnTick className="size-[15px]" />
        </span>
      </button>

      <StepCover step={step} className="w-[46px]" />

      <div className="min-w-0 flex-1">
        <h4 className="text-[15px] font-bold leading-[1.45] text-text-heading lg:text-[16px] [&_:lang(km)]:leading-[1.7]">
          {linkable ? (
            <Link
              href={step.url!}
              target={isExternal ? "_blank" : undefined}
              rel={isExternal ? "noopener noreferrer" : undefined}
              className="focus-field rounded-md transition-colors after:absolute after:inset-0 hover:text-brand"
            >
              <LangText text={title} locale={locale} />
              {isExternal && <ExternalLink className="ml-1 inline size-4 align-[-2px] text-text-muted" aria-label={t("opensInNewTab")} />}
            </Link>
          ) : (
            <LangText text={title} locale={locale} className="text-text-muted" />
          )}
        </h4>
        <p className="mt-0.5 text-label font-normal text-text-muted">
          {note && <LangText text={note} locale={locale} />}
          {note && meta && " · "}
          {localizeDigits(meta, locale)}
        </p>
      </div>

      {linkable && (
        <span
          aria-hidden="true"
          className="hidden min-h-10 shrink-0 items-center gap-2 rounded-[9px] border border-border-strong bg-bg-surface px-4 text-label text-brand transition-colors group-hover:border-brand lg:flex"
        >
          <BookOpen className="size-[15px]" />
          {step.resource_type === "book" ? t("readStep") : t("openStep")}
        </span>
      )}
    </li>
  );
}
