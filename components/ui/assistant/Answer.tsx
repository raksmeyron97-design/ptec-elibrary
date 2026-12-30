"use client";

// One answer: where it came from, the answer, the pages behind it, and what
// the reader can do with it.

import { useState, type ReactNode } from "react";
import Image from "next/image";
import { ArrowRight, BookOpen, Check, ChevronRight, Copy, Flag, Info, Languages, Library, Search } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { toKhmerDigits } from "@/lib/ai/citations";
import { REPORT_REASONS, type ReportReason } from "@/lib/ai/request";
import type { ResultKind, Source } from "@/lib/ai/response";
import { answerBlocks, citedPages, plainAnswer, type AnswerPiece } from "@/lib/ask/answer-text";
import { setVerdict } from "@/lib/ask/assistant-store";
import type { AnswerTurn, AskRecordRef } from "@/lib/ask/conversations";
import { resourceContext } from "@/lib/ask/resource-context";
import type { OpenSource } from "./SourceReader";
import { useAskText } from "./use-ask-text";

const REASON_LABEL = { facts: "wrongFacts", page: "wrongPage", language: "wrongLanguage", off_topic: "wrongTopic" } as const satisfies Record<ReportReason, string>;
const TYPE_LABEL = {
  book: "typeBook",
  research: "typeThesis",
  publication: "typeArticle",
  post: "typePost",
  catalog: "typePrint",
  path: "typePath",
} as const satisfies Record<ResultKind, string>;

interface Props {
  turn: AnswerTurn;
  question: string;
  record: AskRecordRef | null;
  /** Pages of the record with text, and in all, when both are known. */
  coverage: { readable: number; total: number } | null;
  arrived: boolean;
  busy: boolean;
  open: OpenSource | null;
  onOpenSource: (source: OpenSource) => void;
  onAsk: (text: string, options?: { scope?: "library"; fresh?: boolean }) => void;
  /** A link out of the assistant was followed. */
  onLeave: () => void;
  next: string[];
}

export default function Answer({ turn, question, record, coverage, arrived, busy, open, onOpenSource, onAsk, onLeave, next }: Props) {
  const { t, num } = useAskText();
  const sources = turn.sources ?? [];
  const blocks = answerBlocks(turn.text, sources);
  const inText = citedPages(blocks);
  // An answer about a whole document names its pages only in the list.
  const pages = inText.length ? inText : sources.flatMap((s, source) => (s.page === undefined ? [] : [{ source, page: s.page, claim: "" }]));
  // The book in hand is not a search result about itself.
  const results = turn.results?.filter((r) => turn.provenance === "catalogue" || r.slug !== record?.slug) ?? [];
  const manyWorks = new Set(sources.map((s) => s.title)).size > 1;
  const digits = (n: number) => (turn.locale === "km" ? toKhmerDigits(n) : String(n));

  const target = (p: { source: number; page: number; claim: string }): OpenSource | null => {
    const source = sources[p.source];
    const ref = resourceContext(source.url);
    return ref && { turnId: turn.id, ref, source, page: p.page, claim: p.claim, pages };
  };
  const isOpen = (p: { source: number; page: number }) => open?.turnId === turn.id && open.page === p.page && open.source.url === sources[p.source].url;

  const piece = (p: AnswerPiece, key: number): ReactNode => {
    if (p.kind === "text") return p.bold ? <b key={key}>{p.text}</b> : <span key={key}>{p.text}</span>;
    if (p.kind === "link") return <Link key={key} href={p.href} onClick={onLeave} className="asst-link">{p.text}</Link>;
    const source = sources[p.source];
    const to = target(p);
    const label = turn.locale === "km" ? `ទំព័រ ${digits(p.page)}` : `p. ${p.page}`;
    return (
      <button key={key} type="button" className="asst-cite" aria-pressed={isOpen(p)} aria-label={`${source.title}, ${label}`} title={source.title} onClick={() => to && onOpenSource(to)}>
        {manyWorks && <span className="asst-cite__work">{source.title}</span>}
        {label}
      </button>
    );
  };

  const from = (() => {
    const cited = { count: pages.length, n: num(pages.length) };
    switch (turn.provenance) {
      case "pages": {
        const own = record && sources.every((s) => resourceContext(s.url)?.slug === record.slug);
        return { Icon: BookOpen, text: own ? t("fromRecordPages", { kind: record.slugType, ...cited }) : t("fromLibraryPages", cited) };
      }
      case "record": return { Icon: BookOpen, text: t("fromRecord") };
      case "library_info": return { Icon: Info, text: t("fromLibraryInfo") };
      case "catalogue": return { Icon: Library, text: t("fromCatalogue") };
      case "not_found": return { Icon: Search, text: t("fromNotFound") };
      case "uncited": return { Icon: Info, text: t("fromUncited") };
      case "general": return { Icon: Info, text: t("fromGeneral") };
      default: return null;
    }
  })();

  const partial = turn.provenance === "pages" && coverage && coverage.readable < coverage.total * 0.9;

  return (
    <article className={`asst-a${arrived ? " asst-in" : ""}`} data-testid="ask-answer">
      {from && <p className="asst-from"><from.Icon aria-hidden="true" />{from.text}</p>}
      <div className="asst-text" lang={turn.locale}>
        {blocks.map((b, i) => {
          if (b.kind === "paragraph") return <p key={i}>{b.pieces.map(piece)}</p>;
          const List = b.ordered ? "ol" : "ul";
          return <List key={i}>{b.items.map((item, j) => <li key={j}>{item.map(piece)}</li>)}</List>;
        })}
      </div>
      {partial && <p className="asst-limit">{t("limited", { read: num(coverage.readable) })}</p>}

      {pages.length > 0 && (
        <section className="asst-sources" data-testid="ask-sources" aria-label={t("sources")}>
          <h3>{t("sources")}</h3>
          <ul>
            {pages.map((p) => <li key={`${p.source}-${p.page}`}><SourceRow source={sources[p.source]} page={p.page} named={manyWorks} pressed={isOpen(p)} target={target(p)} onOpen={onOpenSource} /></li>)}
          </ul>
        </section>
      )}

      {results.length > 0 && (
        <ul className="asst-results">
          {results.map((r) => (
            <li key={`${r.type}-${r.slug}`}>
              <Link href={r.url} onClick={onLeave}>
                {r.coverUrl
                  ? <Image src={r.coverUrl} alt="" width={44} height={60} sizes="44px" />
                  : <span className="asst-results__blank"><BookOpen aria-hidden="true" /></span>}
                <span><b>{r.title}</b><span>{[r.author, t(TYPE_LABEL[r.type])].filter(Boolean).join(" · ")}</span></span>
              </Link>
            </li>
          ))}
        </ul>
      )}

      {turn.provenance === "not_found" && (
        <div className="asst-btns">
          {record && (
            <button type="button" className="asst-solid" disabled={busy} onClick={() => onAsk(question, { scope: "library", fresh: true })}>
              <Search aria-hidden="true" />{t("searchLibrary")}
            </button>
          )}
          <Link href="/contact" onClick={onLeave} className="asst-line">{t("askLibrarian")}</Link>
        </div>
      )}

      <Tools turn={turn} question={question} record={record} busy={busy} onAsk={onAsk} />

      {next.length > 0 && (
        <div className="asst-next">
          {next.map((q) => <button key={q} type="button" disabled={busy} onClick={() => onAsk(q)}><ArrowRight aria-hidden="true" /><span>{q}</span></button>)}
        </div>
      )}
    </article>
  );
}

function SourceRow({ source, page, named, pressed, target, onOpen }: { source: Source; page: number; named: boolean; pressed: boolean; target: OpenSource | null; onOpen: (s: OpenSource) => void }) {
  const { t, num } = useAskText();
  const content = (
    <>
      <b>{t("page", { page: num(page) })}</b>
      <span>{named ? source.title : source.snippet ?? source.title}</span>
      <ChevronRight aria-hidden="true" />
    </>
  );
  return target
    ? <button type="button" aria-pressed={pressed} onClick={() => onOpen(target)}>{content}</button>
    : <Link href={source.url}>{content}</Link>;
}

function Tools({ turn, question, record, busy, onAsk }: Pick<Props, "turn" | "question" | "record" | "busy" | "onAsk">) {
  const { t } = useAskText();
  const [copied, setCopied] = useState(false);
  const [asking, setAsking] = useState(false);
  const [status, setStatus] = useState<"idle" | "sending" | "failed">("idle");

  const copy = async () => {
    try {
      await navigator.clipboard.writeText(plainAnswer(turn.text));
      setCopied(true);
      setTimeout(() => setCopied(false), 2_000);
    } catch {
      // Permission refused. The answer is still there to select.
    }
  };
  const send = async (body: Record<string, unknown>) => {
    const res = await fetch("/api/ai/report", { method: "POST", headers: { "Content-Type": "application/json" }, body: JSON.stringify(body) }).catch(() => null);
    return !!res?.ok;
  };
  const report = async (reason: ReportReason) => {
    setStatus("sending");
    const ok = await send({
      reason,
      question,
      answer: turn.text,
      locale: turn.locale,
      ...(record ? { recordType: record.slugType, recordSlug: record.slug, recordTitle: record.title } : {}),
      sources: (turn.sources ?? []).map(({ title, page, url }) => ({ title, page, url })),
    });
    setStatus(ok ? "idle" : "failed");
    if (ok) {
      setAsking(false);
      setVerdict(turn.id, "reported");
    }
  };
  const other = turn.locale === "km" ? t("inEnglish") : t("inKhmer");

  return (
    <>
      <div className="asst-tools">
        <button type="button" onClick={copy}>{copied ? <Check aria-hidden="true" /> : <Copy aria-hidden="true" />}<span aria-live="polite">{copied ? t("copied") : t("copy")}</span></button>
        <button type="button" disabled={busy} onClick={() => onAsk(other)}><Languages aria-hidden="true" />{other}</button>
        {turn.verdict !== "reported" && (
          <>
            <button type="button" aria-pressed={turn.verdict === "helpful"} disabled={turn.verdict === "helpful"} onClick={() => { setAsking(false); setVerdict(turn.id, "helpful"); void send({ helpful: true }); }}>
              <Check aria-hidden="true" />{t("helpful")}
            </button>
            <button type="button" aria-expanded={asking} onClick={() => setAsking((v) => !v)}><Flag aria-hidden="true" />{t("notCorrect")}</button>
          </>
        )}
      </div>
      {asking && (
        <div className="asst-why" role="group" aria-label={t("whatWrong")}>
          <b>{t("whatWrong")}</b>
          <div>
            {REPORT_REASONS.map((r) => <button key={r} type="button" className="asst-line" disabled={status === "sending"} onClick={() => report(r)}>{t(REASON_LABEL[r])}</button>)}
          </div>
          {status === "failed" && <p role="alert">{t("reportFailed")}</p>}
        </div>
      )}
      {turn.verdict === "reported" && <p className="asst-thanks" role="status">{t("reportThanks")}</p>}
    </>
  );
}
