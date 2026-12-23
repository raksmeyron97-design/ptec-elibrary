"use client";

import { useLayoutEffect, useMemo, useRef, useState } from "react";
import Link from "next/link";
import { useRouter } from "next/navigation";
import { useLocale, useTranslations } from "next-intl";
import { ArrowDown, ArrowUp, ExternalLink } from "lucide-react";

import {
  reorderIssueArticles,
  updateJournalIssue,
  updateJournalVolume,
  type AdminIssueArticle,
} from "@/app/actions/journals";
import { useToast } from "@/components/admin/kit";
import { ButtonBusy, Field, Switch, TEXTAREA_CLASS, useDirtyGuard } from "@/components/admin/kit/form";
import { useCan } from "@/components/admin/access/AdminCapabilities";
import {
  formatJournalDate,
  issueHeading,
  issueLabel,
  issueYear,
  titleRestatesNumbering,
  type Journal,
  type JournalIssue,
  type JournalVolume,
} from "@/lib/journals/types";
import { issuePath } from "@/lib/journals/urls";
import { play } from "@/lib/motion/motion";
import CoverPicker, { uploadJournalCover, type CoverValue } from "./CoverPicker";
import { SaveBar } from "./FormParts";
import { StatusDot } from "./PageParts";
import { SaveButton, useSavedTick } from "./motion";
import { LINK, MUTED, PANEL, SECONDARY, SECTION_TITLE } from "./styles";

type IssueRow = JournalIssue & { articleCount: number; articles: AdminIssueArticle[] };

const ARTICLE_TYPES = ["article", "review", "account", "editorial"] as const;
const articleType = (v: string | null) => ARTICLE_TYPES.find((type) => type === v);

/**
 * Volumes and issues: the list on the left, the chosen issue on the right, and
 * each issue at an address of its own (`?tab=issues&issue=<id>`). Numbers are
 * NOT editable here. They come from the articles (0148 finds or creates the
 * issue an article names), and renumbering one would silently move every
 * article in it.
 */
export default function IssuesEditor({
  journal,
  volumes,
  issues,
  issueId,
}: {
  journal: Pick<Journal, "id" | "slug" | "is_published">;
  volumes: JournalVolume[];
  issues: IssueRow[];
  /** From the address; the newest issue when it names none of this journal's. */
  issueId?: string;
}) {
  const t = useTranslations("adminJournals");
  const canEdit = useCan("journals.edit");

  const groups = useMemo(() => {
    const byVolume = new Map<string, IssueRow[]>();
    for (const i of issues) {
      const key = i.volume_id ?? "";
      byVolume.set(key, [...(byVolume.get(key) ?? []), i]);
    }
    const sorted = volumes
      .slice()
      .sort((a, b) => b.volume_number.localeCompare(a.volume_number, "en", { numeric: true }))
      .map((v) => ({ volume: v as JournalVolume | null, issues: byVolume.get(v.id) ?? [] }));
    const loose = byVolume.get("") ?? [];
    return loose.length > 0 ? [...sorted, { volume: null, issues: loose }] : sorted;
  }, [volumes, issues]);

  if (groups.length === 0) {
    return (
      <p className={`${PANEL} p-6 ${MUTED}`}>
        {t("noIssuesYet")} {t("issuesAuto")}
      </p>
    );
  }

  const chosen = issues.find((i) => i.id === issueId) ?? groups.find((g) => g.issues.length > 0)?.issues[0];

  return (
    <div className="grid gap-5 xl:grid-cols-[260px_minmax(0,1fr)] xl:items-start">
      <nav aria-label={t("issuesNav")} className={`${PANEL} py-2`}>
        {groups.map(({ volume, issues: rows }) => (
          <div key={volume?.id ?? "none"} className="py-2">
            <h2 className="px-4 pb-1 text-[13px] font-semibold leading-6 text-text-muted">
              {volume ? [t("issueVolumeN", { volume: volume.volume_number }), volume.year].filter(Boolean).join(" · ") : t("issueNoVolume")}
            </h2>
            {rows.length === 0 && volume && <EmptyVolume volume={volume} canEdit={canEdit} />}
            <ul>
              {rows.map((i) => {
                const current = i.id === chosen?.id;
                return (
                  <li key={i.id}>
                    <Link
                      href={`/admin/journals/${journal.id}?tab=issues&issue=${i.id}`}
                      scroll={false}
                      aria-current={current ? "true" : undefined}
                      className={`focus-field focus-inset flex min-h-11 items-center justify-between gap-3 px-4 py-2 text-sm ${
                        current ? "bg-admin-accent-soft font-semibold text-admin-accent-text" : "text-text-heading hover:bg-paper"
                      }`}
                    >
                      <IssueName issue={i} />
                      <span className="shrink-0 font-normal text-text-muted">
                        {!i.is_published && <>{t("draft")} · </>}
                        {t("articleCount", { count: i.articleCount })}
                      </span>
                    </Link>
                  </li>
                );
              })}
            </ul>
          </div>
        ))}
        <p className={`mx-4 mt-1 border-t border-divider py-3 text-[13px] leading-5 text-text-muted [&:lang(km)]:leading-[1.75]`}>{t("issuesAuto")}</p>
      </nav>

      {chosen && (
        // A new issue, or a different set of articles in the same one, starts
        // the form again: an order can only be saved for the articles it lists.
        <IssueForm
          key={`${chosen.id}|${chosen.articles.map((a) => a.id).sort().join()}`}
          issue={chosen}
          journal={journal}
          canEdit={canEdit}
        />
      )}
    </div>
  );
}

/** "Number 2" under its volume, or the issue's own label or title when it has no number. */
function IssueName({ issue }: { issue: IssueRow }) {
  const t = useTranslations("adminJournals");
  const locale = useLocale();
  return (
    <span className="min-w-0 break-words">
      {!issue.issue_label && issue.issue_number ? t("issueNumberN", { number: issue.issue_number }) : issueLabel(issue, locale)}
    </span>
  );
}

/** A volume no issue names yet: its year is all there is to set. */
function EmptyVolume({ volume, canEdit }: { volume: JournalVolume; canEdit: boolean }) {
  const t = useTranslations("adminJournals");
  const toast = useToast();
  const router = useRouter();
  const stored = volume.year ? String(volume.year) : "";
  const [year, setYear] = useState(stored);
  const [busy, setBusy] = useState(false);

  async function save() {
    setBusy(true);
    const res = await updateJournalVolume(volume.id, { year: year ? Number(year) : null, label: volume.label });
    setBusy(false);
    if (!res.ok) return toast.error(t(res.error));
    toast.success(t("saved"));
    router.refresh();
  }

  return (
    <div className="space-y-2 px-4 pb-1">
      <p className="text-sm text-text-muted">{t("noIssuesYet")}</p>
      {canEdit && (
        <div className="flex items-end gap-2">
          <Field label={t("volumeYearField", { volume: volume.volume_number })}>
            {(p) => <input {...p} inputMode="numeric" value={year} disabled={busy} onChange={(e) => setYear(digits(e.target.value))} />}
          </Field>
          {year !== stored && (
            <button type="button" className={SECONDARY.replace("h-12 sm:h-11", "h-11")} disabled={busy} onClick={save}>
              {busy ? <ButtonBusy label={t("saving")} /> : t("saveChanges")}
            </button>
          )}
        </div>
      )}
    </div>
  );
}

const digits = (v: string) => v.replace(/\D/g, "").slice(0, 4);

function toState(issue: IssueRow) {
  return {
    title: issue.title ?? "",
    title_km: issue.title_km ?? "",
    issue_label: issue.issue_label ?? "",
    published_date: issue.published_date ?? "",
    description: issue.description ?? "",
    description_km: issue.description_km ?? "",
    is_special_issue: issue.is_special_issue,
    is_published: issue.is_published,
    volume_year: issue.volume?.year ? String(issue.volume.year) : "",
    order: issue.articles.map((a) => a.id),
  };
}
type IssueState = ReturnType<typeof toState>;

const same = (a: unknown, b: unknown) => JSON.stringify(a) === JSON.stringify(b);

/**
 * The chosen issue as one draft with one Save: its contents order, its details
 * and its volume's year. Only the parts that changed are sent, and each part
 * that saved counts as saved even when a later one is refused.
 */
function IssueForm({
  issue,
  journal,
  canEdit,
}: {
  issue: IssueRow;
  journal: Pick<Journal, "slug" | "is_published">;
  canEdit: boolean;
}) {
  const t = useTranslations("adminJournals");
  const locale = useLocale();
  const toast = useToast();
  const router = useRouter();
  const [saved, setSaved] = useState<IssueState>(() => toState(issue));
  const [form, setForm] = useState(saved);
  const [cover, setCover] = useState<CoverValue>({ url: issue.cover_url, file: null });
  const [savedCover, setSavedCover] = useState(issue.cover_url);
  const [phase, setPhase] = useState<"idle" | "uploading" | "saving">("idle");
  const [announce, setAnnounce] = useState("");
  const [savedTick, showSavedTick] = useSavedTick();

  // Rows that change place slide there from where they are seen now, which is
  // part-way when the last move is still running.
  const listRef = useRef<HTMLOListElement>(null);
  const lastMove = useRef<{ id: string; tops: Map<string, number> } | null>(null);
  const sliding = useRef<(Animation | null)[]>([]);
  const rowEls = () => [...(listRef.current?.querySelectorAll<HTMLElement>("[data-row]") ?? [])];
  useLayoutEffect(() => {
    const was = lastMove.current;
    lastMove.current = null;
    if (!was) return;
    for (const a of sliding.current) a?.cancel();
    sliding.current = rowEls().flatMap((row) => {
      const id = row.dataset.row ?? "";
      const by = (was.tops.get(id) ?? 0) - row.getBoundingClientRect().top;
      return [
        was.tops.has(id) && by !== 0 ? play(row, [{ transform: `translateY(${by}px)` }, { transform: "none" }], 240) : null,
        id === was.id
          ? play(row, [{ backgroundColor: "var(--ptec-admin-accent-soft)" }, { backgroundColor: "transparent" }], 700, { easing: "ease" })
          : null,
      ];
    });
  }, [form.order]);

  const coverDirty = !!cover.file || cover.url !== savedCover;
  const dirty = coverDirty || !same(form, saved);
  useDirtyGuard(dirty);
  const disabled = !canEdit || phase !== "idle";
  const set = <K extends keyof IssueState>(k: K, v: IssueState[K]) => setForm((f) => ({ ...f, [k]: v }));

  const byId = new Map(issue.articles.map((a) => [a.id, a]));
  const rows = form.order.map((id) => byId.get(id)).filter((a): a is AdminIssueArticle => !!a);
  const volume = issue.volume ?? null;
  const heading = issueHeading({ ...issue, published_date: null, volume: volume && { ...volume, year: null } }, locale);
  const restates = !!form.title.trim() && titleRestatesNumbering(form.title, volume?.volume_number, issue.issue_number);
  const date = formatJournalDate(issue.published_date, locale);
  // The issue has a public page only with a published article in it (journal_issues_public).
  const isPublic = journal.is_published && issue.is_published && issue.articles.some((a) => a.is_published);

  function move(index: number, delta: -1 | 1) {
    const target = index + delta;
    if (target < 0 || target >= rows.length) return;
    const order = form.order.slice();
    const [id] = order.splice(index, 1);
    order.splice(target, 0, id);
    lastMove.current = { id, tops: new Map(rowEls().map((row) => [row.dataset.row ?? "", row.getBoundingClientRect().top])) };
    set("order", order);
    setAnnounce(t("movedAnnounce", { title: rows[index].title, position: target + 1 }));
    // Focus follows the moved row; at either end the button just used is off, so its pair takes over.
    const pressed = delta < 0 ? "up" : "down";
    const atEnd = delta < 0 ? target === 0 : target === rows.length - 1;
    const button = atEnd ? (pressed === "up" ? "down" : "up") : pressed;
    requestAnimationFrame(() => document.getElementById(`toc-${id}-${button}`)?.focus());
  }

  async function save(e: React.FormEvent) {
    e.preventDefault();
    if (disabled || !dirty) return;
    let coverUrl = cover.url;
    if (cover.file) {
      setPhase("uploading");
      try {
        coverUrl = await uploadJournalCover(cover.file);
      } catch (err) {
        setPhase("idle");
        toast.error(t("errorCoverUpload", { message: err instanceof Error ? err.message : String(err) }));
        return;
      }
      // Kept, so a retry after a refused save does not upload it again.
      setCover({ url: coverUrl, file: null });
    }
    setPhase("saving");

    const { order, volume_year, ...details } = form;
    const { order: savedOrder, volume_year: savedYear, ...savedDetails } = saved;
    const steps: { run: () => Promise<{ ok: true } | { ok: false; error: Parameters<typeof t>[0] }>; done: () => void }[] = [];
    if (!same(order, savedOrder)) {
      steps.push({ run: () => reorderIssueArticles(issue.id, order), done: () => setSaved((s) => ({ ...s, order })) });
    }
    if (coverUrl !== savedCover || !same(details, savedDetails)) {
      steps.push({
        run: () => updateJournalIssue(issue.id, { ...details, cover_url: coverUrl }),
        done: () => {
          setSaved((s) => ({ ...s, ...details }));
          setSavedCover(coverUrl);
        },
      });
    }
    if (volume && volume_year !== savedYear) {
      steps.push({
        run: () => updateJournalVolume(volume.id, { year: volume_year ? Number(volume_year) : null, label: volume.label }),
        done: () => setSaved((s) => ({ ...s, volume_year })),
      });
    }
    let failed: Parameters<typeof t>[0] | null = null;
    for (const step of steps) {
      const res = await step.run();
      if (!res.ok) {
        failed = res.error;
        break;
      }
      step.done();
    }
    setPhase("idle");
    if (failed) toast.error(t(failed));
    else {
      toast.success(t("issueSaved"));
      showSavedTick();
    }
    router.refresh();
  }

  function discard() {
    setForm(saved);
    setCover({ url: savedCover, file: null });
    setAnnounce("");
  }

  const tag = (l: "en" | "km", label: string) => ({
    label: (
      <>
        {label}
        <span className="sr-only"> ({l === "en" ? t("english") : t("khmer")})</span>
      </>
    ),
    labelSuffix: (
      <span className="text-[13px] text-text-muted" lang={l} aria-hidden="true">
        {l === "en" ? t("english") : t("khmer")}
      </span>
    ),
  });
  const moveButton =
    "focus-field inline-flex h-11 w-11 items-center justify-center rounded-lg border border-divider text-text-body hover:text-admin-accent-text disabled:opacity-40";

  return (
    <form onSubmit={save} noValidate className="min-w-0">
      <div className={PANEL}>
        <div className="flex flex-wrap items-center justify-between gap-x-6 gap-y-3 px-5 py-5">
          <div className="min-w-0">
            <h2 className={`${SECTION_TITLE} text-xl`}>{heading}</h2>
            <p className={`mt-0.5 ${MUTED}`}>
              {[issueYear(issue), date && t("onlineDate", { date })].filter(Boolean).join(" · ")}
              {isPublic && (
                <>
                  {(issueYear(issue) || date) && " · "}
                  <a
                    href={issuePath(journal.slug, issue.slug)}
                    target="_blank"
                    rel="noopener noreferrer"
                    className={`${LINK} inline-flex items-center gap-1.5`}
                  >
                    {t("viewPage")}
                    <ExternalLink className="h-3.5 w-3.5" aria-hidden="true" />
                    <span className="sr-only">({t("newTab")})</span>
                  </a>
                </>
              )}
            </p>
          </div>
          <div className="min-w-36">
            <Switch
              variant="row"
              checked={form.is_published}
              onChange={(v) => set("is_published", v)}
              label={t("published")}
              disabled={disabled}
            />
          </div>
        </div>

        <section aria-labelledby="issue-contents" className="border-t border-divider">
          <div className="px-5 py-4">
            <h3 id="issue-contents" className={SECTION_TITLE}>
              {t("tocHeading")}
            </h3>
            <p className={`mt-0.5 ${MUTED}`}>{t("tocHint")}</p>
            <p className="sr-only" aria-live="polite">
              {announce}
            </p>
          </div>
          {rows.length === 0 ? (
            <p className={`border-t border-divider px-5 py-4 ${MUTED}`}>{t("noArticlesInIssue")}</p>
          ) : (
            <ol ref={listRef} className="divide-y divide-divider border-t border-divider">
              {rows.map((a, i) => {
                const type = articleType(a.article_type);
                const pages = a.page_start ? (a.page_end ? `${a.page_start}–${a.page_end}` : a.page_start) : null;
                return (
                  <li key={a.id} data-row={a.id} className="flex flex-wrap items-start gap-x-4 gap-y-2 px-5 py-3.5 text-sm sm:flex-nowrap">
                    <span className="w-5 shrink-0 leading-6 tabular-nums text-text-muted" aria-hidden="true">
                      {i + 1}
                    </span>
                    <span className="min-w-0 flex-1 basis-[calc(100%-2.25rem)] sm:basis-0">
                      <Link
                        href={`/admin/publications/edit/${a.id}`}
                        className="focus-field break-words rounded-sm font-medium leading-6 text-text-heading underline-offset-2 hover:text-admin-accent-text hover:underline"
                      >
                        {a.title}
                      </Link>
                      <span className="mt-0.5 flex flex-wrap items-center gap-x-4 gap-y-1 text-[13px] leading-6 text-text-muted">
                        {type && <span>{t(`articleType.${type}`)}</span>}
                        {!a.is_published && <StatusDot on={false} label={t("draftArticle")} />}
                      </span>
                    </span>
                    {pages && (
                      <span className="ml-9 shrink-0 leading-6 tabular-nums text-text-body sm:ml-0">
                        <span className="sr-only">{t("pagesShort", { range: pages })}</span>
                        <span aria-hidden="true">{pages}</span>
                      </span>
                    )}
                    {canEdit && rows.length > 1 && (
                      <span className="ml-auto flex shrink-0 gap-1.5">
                        <button
                          id={`toc-${a.id}-up`}
                          type="button"
                          className={moveButton}
                          disabled={i === 0 || disabled}
                          onClick={() => move(i, -1)}
                          aria-label={`${t("moveUp")}: ${a.title}`}
                        >
                          <ArrowUp className="h-4 w-4" aria-hidden="true" />
                        </button>
                        <button
                          id={`toc-${a.id}-down`}
                          type="button"
                          className={moveButton}
                          disabled={i === rows.length - 1 || disabled}
                          onClick={() => move(i, 1)}
                          aria-label={`${t("moveDown")}: ${a.title}`}
                        >
                          <ArrowDown className="h-4 w-4" aria-hidden="true" />
                        </button>
                      </span>
                    )}
                  </li>
                );
              })}
            </ol>
          )}
        </section>

        <section aria-labelledby="issue-details" className="space-y-5 border-t border-divider px-5 py-5">
          <h3 id="issue-details" className={SECTION_TITLE}>
            {t("issueDetails")}
          </h3>
          <div className="grid gap-x-4 gap-y-5 sm:grid-cols-2">
            <Field label={t("issueDate")}>
              {(p) => <input {...p} type="date" value={form.published_date} disabled={disabled} onChange={(e) => set("published_date", e.target.value)} />}
            </Field>
            {volume && (
              <Field label={t("volumeYear")} hint={t("volumeYearHint", { volume: volume.volume_number })}>
                {(p) => (
                  <input {...p} inputMode="numeric" value={form.volume_year} disabled={disabled} onChange={(e) => set("volume_year", digits(e.target.value))} />
                )}
              </Field>
            )}
            <Field {...tag("en", t("issueTitle"))} hint={restates ? t("issueTitleRestates") : t("issueTitleHint")}>
              {(p) => <input {...p} lang="en" value={form.title} disabled={disabled} onChange={(e) => set("title", e.target.value)} />}
            </Field>
            <Field {...tag("km", t("issueTitle"))}>
              {(p) => <input {...p} lang="km" value={form.title_km} disabled={disabled} onChange={(e) => set("title_km", e.target.value)} />}
            </Field>
            <Field {...tag("en", t("fieldDescription"))}>
              {(p) => (
                <textarea {...p} rows={4} lang="en" className={TEXTAREA_CLASS} value={form.description} disabled={disabled} onChange={(e) => set("description", e.target.value)} />
              )}
            </Field>
            <Field {...tag("km", t("fieldDescription"))}>
              {(p) => (
                <textarea {...p} rows={4} lang="km" className={TEXTAREA_CLASS} value={form.description_km} disabled={disabled} onChange={(e) => set("description_km", e.target.value)} />
              )}
            </Field>
            <Field
              label={t("issueLabelField")}
              hint={t("issueLabelHint", { label: issueLabel({ ...issue, issue_label: null }, locale) })}
            >
              {(p) => <input {...p} value={form.issue_label} disabled={disabled} onChange={(e) => set("issue_label", e.target.value)} />}
            </Field>
          </div>
          <CoverPicker label={t("issueCover")} value={cover} onChange={setCover} disabled={disabled} />
          <div className="border-t border-divider pt-4">
            <Switch
              variant="row"
              checked={form.is_special_issue}
              onChange={(v) => set("is_special_issue", v)}
              label={t("issueSpecial")}
              disabled={disabled}
            />
          </div>
        </section>
      </div>

      {canEdit && (
        <div className="sticky bottom-4 z-30 mt-5">
          <SaveBar dirty={dirty}>
            {dirty && (
              <button type="button" className={SECONDARY} disabled={phase !== "idle"} onClick={discard}>
                {t("discard")}
              </button>
            )}
            <SaveButton label={t("saveIssue")} uploading={t("uploadingCover")} phase={phase} saved={savedTick && !dirty} disabled={!dirty} />
          </SaveBar>
        </div>
      )}
    </form>
  );
}
