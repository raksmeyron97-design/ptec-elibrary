"use client";

// The assistant on a page of its own: the reader's questions, the
// conversation, and the page an answer came from, side by side.

import { useEffect, useEffectEvent, useId, useRef, useState, type CSSProperties, type PointerEvent as ReactPointerEvent } from "react";
import Image from "next/image";
import { PanelLeft, Plus, X } from "lucide-react";
import { Link, useRouter } from "@/i18n/navigation";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import {
  currentConversation,
  deleteConversation,
  openConversation,
  recordKey,
  setOpen,
  setRecord,
  startNew,
  useAssistant,
} from "@/lib/ask/assistant-store";
import { recordPath, type AskResourceContext } from "@/lib/ask/resource-context";
import AssistantView from "./AssistantView";
import QuestionHistory from "./QuestionHistory";
import SourceReader, { type OpenSource } from "./SourceReader";
import { useAskText } from "./use-ask-text";
import "./assistant.css";

const WIDTH = { min: 220, max: 440, start: 288 } as const;
const clamp = (w: number) => Math.round(Math.min(WIDTH.max, Math.max(WIDTH.min, w)));
const WIDTH_KEY = "ptec.assistant.width";
const NARROW = "(max-width: 819.98px)";

function recordFromAddress(): AskResourceContext | null {
  const params = new URLSearchParams(location.search);
  const slug = params.get("slug")?.slice(0, 200);
  const slugType = params.get("type");
  return slug && (slugType === "book" || slugType === "research" || slugType === "publication") ? { slug, slugType } : null;
}

export default function AssistantPage() {
  const { t, num } = useAskText();
  const s = useAssistant();
  const router = useRouter();
  const headingId = useId();
  const roomForSource = useMediaQuery("(min-width: 1240px)");
  const narrow = useMediaQuery(NARROW);
  const [source, setSource] = useState<OpenSource | null>(null);
  const [drawer, setDrawer] = useState(false);
  const [hidden, setHidden] = useState(false);
  const [sliding, setSliding] = useState(false);
  const [dragging, setDragging] = useState(false);
  const [width, setWidth] = useState<number>(WIDTH.start);
  const [undo, setUndo] = useState<(() => void) | null>(null);
  const rootRef = useRef<HTMLDivElement>(null);
  const conversation = currentConversation(s);
  const { record } = s;
  const known = record ? s.records[recordKey(record)] : undefined;
  const details = known && typeof known === "object" ? known : null;
  const kind = record?.slugType ?? "book";
  const sources = (() => {
    const turn = source && conversation?.turns.find((x) => x.id === source.turnId);
    return turn?.role === "assistant" ? turn.sources ?? [] : [];
  })();

  // The address says which question or record. Read once the account is known,
  // because the questions belong to it.
  const readAddress = useEffectEvent(() => {
    const wanted = new URLSearchParams(location.search).get("c");
    if (wanted && wanted !== s.currentId && openConversation(wanted)) return;
    const from = recordFromAddress();
    if (from && !wanted) setRecord(from);
  });
  useEffect(() => {
    readAddress();
  }, [s.owner]);
  useEffect(() => {
    const saved = Number(localStorage.getItem(WIDTH_KEY));
    // eslint-disable-next-line react-hooks/set-state-in-effect -- the saved width exists only in the browser
    if (saved) setWidth(clamp(saved));
  }, []);

  // ...and keeps saying it, so a reload comes back to the same question.
  const conversationId = conversation?.id;
  const slug = record?.slug;
  useEffect(() => {
    if (!s.owner) return;
    const query = conversationId ? `?c=${conversationId}` : slug ? `?type=${kind}&slug=${encodeURIComponent(slug)}` : "";
    if (query !== location.search) window.history.replaceState(null, "", location.pathname + query);
  }, [s.owner, conversationId, slug, kind]);

  useEffect(() => {
    if (!undo) return;
    const timer = setTimeout(() => setUndo(null), 8_000);
    return () => clearTimeout(timer);
  }, [undo]);

  const focus = (selector: string) => requestAnimationFrame(() => rootRef.current?.querySelector<HTMLElement>(selector)?.focus({ preventScroll: true }));
  const showHistory = () => {
    if (narrow) setDrawer(true);
    else {
      setSliding(true);
      setHidden(false);
    }
    focus("[data-hist-hide]");
  };
  const hideHistory = () => {
    if (narrow) setDrawer(false);
    else {
      setSliding(true);
      setHidden(true);
    }
    focus(".asst-open-hist");
  };
  const fresh = () => {
    setSource(null);
    setDrawer(false);
    startNew();
    focus("[data-ask-input]");
  };
  const resize = (w: number) => {
    setWidth(clamp(w));
    localStorage.setItem(WIDTH_KEY, String(clamp(w)));
  };
  const drag = (e: ReactPointerEvent<HTMLDivElement>) => {
    if (e.button) return;
    e.preventDefault();
    const grip = e.currentTarget;
    const left = rootRef.current!.getBoundingClientRect().left;
    let at = width;
    grip.setPointerCapture(e.pointerId);
    setSliding(false);
    setDragging(true);
    const move = (ev: PointerEvent) => {
      at = ev.clientX - left;
      setWidth(clamp(at));
    };
    grip.addEventListener("pointermove", move);
    grip.addEventListener("lostpointercapture", () => {
      grip.removeEventListener("pointermove", move);
      setDragging(false);
      // Dragged well past the narrowest width: the reader wants it gone.
      if (at < 140) hideHistory();
      else resize(at);
    }, { once: true });
  };

  const onEscape = useEffectEvent((e: KeyboardEvent) => {
    if (e.key !== "Escape") return;
    if (drawer) hideHistory();
    else if (source) setSource(null);
  });
  useEffect(() => {
    const listener = (e: KeyboardEvent) => onEscape(e);
    window.addEventListener("keydown", listener);
    return () => window.removeEventListener("keydown", listener);
  }, []);

  const leave = record ? t("backToRecord", { kind }) : t("leavePage");
  const close = (
    <button type="button" className="asst-sq" aria-label={leave} title={leave} onClick={() => {
      if (record) {
        setOpen(true); // the conversation goes on beside the book
        router.push(recordPath(record));
      } else router.push("/");
    }}><X aria-hidden="true" /></button>
  );

  return (
    <div
      ref={rootRef}
      data-assistant-page
      data-drawer={drawer}
      data-hidden={hidden}
      data-sliding={sliding}
      className="asst-full"
      style={{ "--asst-hist": `${width}px` } as CSSProperties}
    >
      {drawer && <div className="asst-full__scrim" aria-hidden="true" onClick={hideHistory} />}
      <QuestionHistory
        onNew={fresh}
        onHide={hideHistory}
        onOpen={(id) => { setSource(null); setDrawer(false); openConversation(id); }}
        onDelete={(id) => {
          if (id === s.currentId) setSource(null);
          const back = deleteConversation(id);
          setUndo(() => back);
        }}
      />
      <div
        className="asst-grip"
        role="separator"
        aria-orientation="vertical"
        aria-label={t("resize")}
        aria-valuemin={WIDTH.min}
        aria-valuemax={WIDTH.max}
        aria-valuenow={width}
        tabIndex={0}
        data-dragging={dragging}
        onPointerDown={drag}
        onDoubleClick={() => resize(WIDTH.start)}
        onKeyDown={(e) => {
          if (e.key !== "ArrowLeft" && e.key !== "ArrowRight") return;
          e.preventDefault();
          setSliding(false);
          resize(width + (e.key === "ArrowLeft" ? -16 : 16));
        }}
      />
      <AssistantView
        heading="h1"
        headingId={headingId}
        open={source}
        onOpenSource={setSource}
        sourceOutside={roomForSource}
        onLeave={() => {}}
        before={<button type="button" className="asst-sq asst-open-hist" style={{ marginLeft: -12 }} aria-label={t("showQuestions")} title={t("showQuestions")} onClick={showHistory}><PanelLeft aria-hidden="true" /></button>}
        actions={<><button type="button" className="asst-sq asst-new" aria-label={t("newQuestion")} title={t("newQuestion")} onClick={fresh}><Plus aria-hidden="true" /></button>{close}</>}
      />
      {roomForSource && (
        <div className="asst-side">
          {source
            ? <SourceReader open={source} sources={sources} onLeave={() => {}} onClose={() => setSource(null)}
                onOpen={(p) => setSource({ ...source, page: p.page, claim: p.claim, source: sources[p.source] })} />
            : (
              <section aria-label={t("answeringFrom")}>
                <div className="asst-bar"><h2><span>{t("answeringFrom")}</span></h2></div>
                <div className="asst-side__in">
                  {record && s.scope === "record" ? (
                    <>
                      <div className="asst-side__rec">
                        {details?.coverUrl && <Image src={details.coverUrl} alt="" width={84} height={120} sizes="84px" />}
                        <div>
                          <b>{details?.title ?? record.title ?? t("scopeRecord", { kind })}</b>
                          {details?.author && <p>{details.author}</p>}
                          {!!details?.readablePages && <p>{t.rich("coverAll", { kind, count: details.readablePages, read: num(details.readablePages), b: (c) => c })}</p>}
                        </div>
                      </div>
                      <Link href={recordPath(record)} className="asst-line">{t("viewRecord", { kind })}</Link>
                    </>
                  ) : <><b>{t("scopeLibrary")}</b><p>{t("wholeLibraryHint")}</p></>}
                </div>
              </section>
            )}
        </div>
      )}
      {undo && (
        <div className="asst-toast" role="status">
          {t("deleted")}<button type="button" onClick={() => { undo(); setUndo(null); }}>{t("undo")}</button>
        </div>
      )}
    </div>
  );
}
