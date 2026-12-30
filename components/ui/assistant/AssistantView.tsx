"use client";

// The assistant itself: header, where to look, the conversation, the question
// box. The book panel, the phone sheet and the full page all draw this.

import { useEffect, useRef, type ReactNode } from "react";
import NextLink from "next/link";
import { usePathname } from "next/navigation";
import { ArrowRight, ArrowUp, Languages, RotateCcw, TriangleAlert } from "lucide-react";
import { useSession } from "@/components/providers/SessionProvider";
import {
  askQuestion,
  currentConversation,
  loadRecord,
  recordKey,
  setDraft,
  setLanguage,
  setOwner,
  setScope,
  useAssistant,
  type AnswerLanguage,
  type FailedQuestion,
} from "@/lib/ask/assistant-store";
import type { AskRecordRef } from "@/lib/ask/conversations";
import Answer from "./Answer";
import AssistantIcon from "./AssistantIcon";
import SourceReader, { type OpenSource } from "./SourceReader";
import { useAskText } from "./use-ask-text";
import "./assistant.css";

/** Failures where asking again now cannot work. */
const FINAL: ReadonlySet<FailedQuestion["failure"]["kind"]> = new Set(["quota", "auth"]);

export default function AssistantView({ headingId, heading: Heading = "h2", before, actions, open, onOpenSource, sourceOutside = false, onLeave }: {
  headingId: string;
  heading?: "h1" | "h2";
  /** Controls in front of the title, and after it. */
  before?: ReactNode;
  actions: ReactNode;
  open: OpenSource | null;
  onOpenSource: (source: OpenSource | null) => void;
  /** The source page has a column of its own, so it is not drawn over the answers. */
  sourceOutside?: boolean;
  onLeave: () => void;
}) {
  const { t, locale, num } = useAskText();
  const { user, loading } = useSession();
  const s = useAssistant();
  const owner = user?.id ?? null;
  const { record } = s;
  const conversation = currentConversation(s);
  const turns = conversation?.turns ?? [];
  const pending = s.pending?.conversationId === s.currentId ? s.pending : null;
  const failed = s.failed?.conversationId === s.currentId ? s.failed : null;
  const known = record ? s.records[recordKey(record)] : undefined;
  const readable = known && typeof known === "object" ? known : null;
  const busy = !!s.pending;

  useEffect(() => {
    if (!loading) setOwner(owner);
  }, [loading, owner]);
  useEffect(() => {
    if (record && s.owner) loadRecord(record);
  }, [record, s.owner]);

  // Bring the newest question to the top, so its answer is read from the start.
  const logRef = useRef<HTMLDivElement>(null);
  const questions = turns.filter((x) => x.role === "user").length + (pending || failed ? 1 : 0);
  useEffect(() => {
    const log = logRef.current;
    const last = log?.querySelector<HTMLElement>("[data-question]:last-of-type") ?? null;
    if (!log) return;
    const all = log.querySelectorAll<HTMLElement>("[data-question]");
    const target = all[all.length - 1] ?? last;
    log.scrollTo({ top: target ? target.offsetTop - 16 : 0, behavior: pending && !matchMedia("(prefers-reduced-motion: reduce)").matches ? "smooth" : "auto" });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- a new question or another conversation, not every stage
  }, [questions, s.currentId]);

  const ask = (text: string, options: { scope?: "library"; fresh?: boolean } = {}) => {
    onOpenSource(null);
    void askQuestion(text, { ...options, uiLocale: locale });
  };

  const kind = record?.slugType ?? "book";
  const starters = record && s.scope === "record"
    ? [t("bookStarter1", { kind }), kind === "book" ? t("bookStarter2") : t("workStarter2"), t("bookStarter3", { kind })]
    : [t("starter1"), t("starter2"), t("starter3")];
  const asked = new Set(turns.filter((x) => x.role === "user").map((x) => x.text));
  const next = starters.filter((q) => !asked.has(q)).slice(0, 2);
  const stage = pending && { reading: "stageReading", searching: "stageSearching", writing: "stageWriting", checking: "stageChecking" } as const;
  const last = turns[turns.length - 1];
  const openTurn = open && turns.find((x) => x.id === open.turnId);
  const openSources = openTurn?.role === "assistant" ? openTurn.sources ?? [] : [];

  return (
    <div className={`asst${locale === "km" ? " asst--km" : ""}`}>
      <div className="asst-bar">
        {before}
        <Heading id={headingId}><span className="asst-badge"><AssistantIcon /></span><span>{t("title")}</span></Heading>
        {actions}
      </div>

      {!loading && !user ? <SignIn onLeave={onLeave} /> : (
        <>
          <ScopeBar record={record} scope={s.scope} closed={known === null} readable={readable} />
          <div className="asst-log" ref={logRef} data-sheet-body tabIndex={0} role="group" aria-label={t("title")}>
            {!turns.length && !pending && !failed && (
              <div className="asst-start">
                <h3>{t("startTitle")}</h3>
                <p>{t("startHint")}</p>
                <div>
                  {starters.map((q) => <button key={q} type="button" disabled={busy || !s.owner || s.remaining === 0} onClick={() => ask(q)}><span>{q}</span><ArrowRight aria-hidden="true" /></button>)}
                </div>
              </div>
            )}
            {turns.map((turn, i) => turn.role === "user"
              ? <Question key={turn.id} text={turn.text} />
              : (
                <Answer
                  key={turn.id}
                  turn={turn}
                  question={turns[i - 1]?.text ?? ""}
                  record={record && readable ? { ...record, title: readable.title } : record}
                  coverage={readable?.totalPages ? { readable: readable.readablePages, total: readable.totalPages } : null}
                  arrived={s.arrived === turn.id}
                  busy={busy}
                  open={open}
                  onOpenSource={onOpenSource}
                  onAsk={ask}
                  onLeave={onLeave}
                  next={turn === last && !pending && !failed && s.remaining !== 0 ? next : []}
                />
              ))}
            {pending && (
              <>
                <Question text={pending.text} moving />
                <p className="asst-wait"><PageTurn /><span key={pending.stage}>{t(stage![pending.stage])}</span></p>
              </>
            )}
            {failed && (
              <>
                <Question text={failed.text} />
                <div className="asst-error" role="alert">
                  <p className="asst-from"><TriangleAlert aria-hidden="true" />{t("failedTitle")}</p>
                  <p>{t(failed.failure.message)} {failed.refunded && t("notCounted")}</p>
                  {failed.failure.ref && <p className="asst-error__ref">{t("errorRef", { ref: failed.failure.ref })}</p>}
                  {!FINAL.has(failed.failure.kind) && (
                    <div className="asst-btns"><button type="button" className="asst-solid" disabled={busy} onClick={() => ask(failed.text, { fresh: failed.fresh })}><RotateCcw aria-hidden="true" />{t("retry")}</button></div>
                  )}
                </div>
              </>
            )}
          </div>
          {/* Only the outcome is spoken; the answer is read by moving to it. */}
          <p className="sr-only" role="status">{pending ? t("stageReading") : last?.role === "assistant" && last.id === s.arrived ? last.text.slice(0, 300) : ""}</p>
          <Composer busy={busy} ready={!!s.owner} record={s.scope === "record" ? record : null} draft={s.draft} language={s.language}
            exhausted={s.remaining === 0}
            left={s.remaining !== null && s.limit !== null ? t("remaining", { left: num(s.remaining), limit: num(s.limit) }) : null}
            onAsk={ask} />
        </>
      )}
      {open && !sourceOutside && (
        <SourceReader open={open} sources={openSources} onLeave={onLeave} onClose={() => onOpenSource(null)}
          onOpen={(p) => onOpenSource({ ...open, page: p.page, claim: p.claim, source: openSources[p.source] })} />
      )}
    </div>
  );
}

function Question({ text, moving = false }: { text: string; moving?: boolean }) {
  return <div className={`asst-q${moving ? " asst-q--in" : ""}`} data-question><p>{text}</p></div>;
}

function PageTurn() {
  return (
    <svg viewBox="0 0 24 24" aria-hidden="true">
      <path d="M12 7v13M3 18V5h6a3 3 0 0 1 3 3 3 3 0 0 1 3-3h6v13h-6a3 3 0 0 0-3 2 3 3 0 0 0-3-2z" />
      <path className="asst-leaf" d="M12 8a3 3 0 0 1 3-3h6v13h-6a3 3 0 0 0-3 2z" />
    </svg>
  );
}

function SignIn({ onLeave }: { onLeave: () => void }) {
  const { t } = useAskText();
  const pathname = usePathname();
  return (
    <div className="asst-log">
      <div className="asst-start">
        <h3>{t("startTitle")}</h3>
        <p>{t("loginRequired")} {t("startHint")}</p>
        <div className="asst-btns asst-btns--plain">
          <NextLink href={`/auth/login?callbackUrl=${encodeURIComponent(pathname ?? "/")}`} onClick={onLeave} className="asst-solid">{t("loginButton")}</NextLink>
        </div>
      </div>
    </div>
  );
}

function ScopeBar({ record, scope, closed, readable }: { record: AskRecordRef | null; scope: "record" | "library"; closed: boolean; readable: { readablePages: number; totalPages: number | null } | null }) {
  const { t, num } = useAskText();
  const kind = record?.slugType ?? "book";
  const b = (chunks: ReactNode) => <b>{chunks}</b>;
  const cover = (() => {
    if (closed) return t("coverClosed", { kind });
    if (!record || scope === "library") return t("coverLibrary");
    if (!readable) return null;
    const { readablePages: read, totalPages: total } = readable;
    if (!read) return t("coverNone", { kind });
    return total && read < total
      ? t.rich("coverPartial", { read: num(read), total: num(total), b })
      : t.rich("coverAll", { kind, count: read, read: num(read), b });
  })();
  return (
    <div className="asst-scope">
      {record && (
        <div className="asst-seg" role="group" aria-label={t("scopeLabel")} data-scope={scope}>
          <button type="button" aria-pressed={scope === "record"} disabled={closed} onClick={() => setScope("record")}>{t("scopeRecord", { kind })}</button>
          <button type="button" aria-pressed={scope === "library"} onClick={() => setScope("library")}>{t("scopeLibrary")}</button>
        </div>
      )}
      <p className="asst-cover">{cover ?? "\u00a0"}</p>
    </div>
  );
}

function Composer({ busy, ready, record, draft, language, exhausted, left, onAsk }: {
  busy: boolean;
  ready: boolean;
  record: AskRecordRef | null;
  draft: string;
  language: AnswerLanguage;
  exhausted: boolean;
  left: string | null;
  onAsk: (text: string) => void;
}) {
  const { t } = useAskText();
  const label = record ? t("placeholderRecord", { kind: record.slugType }) : t("placeholder");
  const canSend = ready && !busy && !exhausted && !!draft.trim();
  const send = () => {
    if (!canSend) return;
    onAsk(draft);
    setDraft("");
  };
  return (
    <form className="asst-comp" onSubmit={(e) => { e.preventDefault(); send(); }}>
      {exhausted && <p className="asst-quota" role="status">{t("quotaReached")}</p>}
      <div className="asst-field">
        <textarea
          data-ask-input
          value={draft}
          maxLength={500}
          rows={1}
          aria-label={label}
          placeholder={label}
          disabled={exhausted}
          onChange={(e) => setDraft(e.target.value)}
          onKeyDown={(e) => {
            // Khmer is typed through an input method on some phones and PCs;
            // Enter then picks a word and must not send the question.
            if (e.key === "Enter" && !e.shiftKey && !e.nativeEvent.isComposing) {
              e.preventDefault();
              send();
            }
          }}
        />
        <div className="asst-row">
          <label className="asst-lang">
            <Languages aria-hidden="true" />
            <span className="sr-only">{t("answerIn")}</span>
            <select value={language} onChange={(e) => setLanguage(e.target.value as AnswerLanguage)}>
              <option value="auto">{t("sameLanguage")}</option>
              <option value="km" lang="km">ខ្មែរ</option>
              <option value="en" lang="en">English</option>
            </select>
          </label>
          <button type="submit" className="asst-solid asst-send" disabled={!canSend}><ArrowUp aria-hidden="true" />{t("send")}</button>
        </div>
      </div>
      <p className="asst-foot"><span>{t("disclaimer")}</span>{left && <span>{left}</span>}</p>
    </form>
  );
}
