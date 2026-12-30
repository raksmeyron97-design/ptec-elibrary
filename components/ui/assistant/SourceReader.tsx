"use client";

// The page an answer came from, beside the answer, with the sentence that
// supports it marked. This is what makes a citation something a reader can
// check in one tap instead of a promise.

import { useEffect, useRef, useState } from "react";
import { ArrowLeft, Bookmark, BookOpen, Check } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { saveSourceToResearch } from "@/app/actions/reading-lists";
import type { SourcePage } from "@/lib/ai/ask-record";
import type { Source } from "@/lib/ai/response";
import type { AskResourceContext } from "@/lib/ask/resource-context";
import { hasKhmer } from "@/lib/search/normalize";
import { useAskText } from "./use-ask-text";

export interface OpenSource {
  turnId: string;
  ref: AskResourceContext;
  source: Source;
  page: number;
  claim: string;
  /** Every page the answer used, for the tabs. */
  pages: { source: number; page: number; claim: string }[];
}

type Loaded = { key: string; page: SourcePage } | { key: string; error: "missing" | "restricted" | "failed" };

export default function SourceReader({ open, sources, onOpen, onClose, onLeave }: {
  open: OpenSource;
  sources: readonly Source[];
  onOpen: (page: { source: number; page: number; claim: string }) => void;
  onClose: () => void;
  onLeave: () => void;
}) {
  const { t, num } = useAskText();
  const key = JSON.stringify([open.ref, open.page, open.claim]);
  const [loaded, setLoaded] = useState<Loaded | null>(null);
  const [attempt, setAttempt] = useState(0);
  const now = loaded?.key === key ? loaded : null;
  const markRef = useRef<HTMLElement>(null);
  const closeRef = useRef<HTMLButtonElement>(null);

  useEffect(() => {
    closeRef.current?.focus({ preventScroll: true });
  }, []);

  useEffect(() => {
    const [ref, page, claim] = JSON.parse(key) as [AskResourceContext, number, string];
    const abort = new AbortController();
    fetch("/api/ai/source", {
      method: "POST",
      headers: { "Content-Type": "application/json" },
      body: JSON.stringify({ type: ref.slugType, slug: ref.slug, page, claim }),
      signal: abort.signal,
    })
      .then(async (res) => {
        if (res.ok) setLoaded({ key, page: ((await res.json()) as { source: SourcePage }).source });
        else setLoaded({ key, error: res.status === 404 ? "missing" : res.status === 403 ? "restricted" : "failed" });
      })
      .catch(() => {
        if (!abort.signal.aborted) setLoaded({ key, error: "failed" });
      });
    return () => abort.abort();
  }, [key, attempt]);

  useEffect(() => {
    markRef.current?.scrollIntoView({ block: "center" });
  }, [loaded]);

  const page = now && "page" in now ? now.page : null;
  const error = now && "error" in now ? now.error : null;
  const named = new Set(sources.map((s) => s.title)).size > 1;

  return (
    <section className="asst-reader" aria-label={t("sourceTitle")}>
      <div className="asst-bar">
        <button ref={closeRef} type="button" className="asst-sq" onClick={onClose} aria-label={t("closeSource")} title={t("closeSource")}><ArrowLeft aria-hidden="true" /></button>
        <h2>{t("sourceTitle")}</h2>
      </div>
      <div className="asst-reader__body" data-sheet-body tabIndex={0} role="group" aria-label={open.source.title}>
        <p className="asst-reader__work">{open.source.title}</p>
        {open.pages.length > 1 && (
          <div className="asst-tabs">
            {open.pages.map((p) => {
              const s = sources[p.source];
              if (!s) return null;
              return (
                <button key={`${p.source}-${p.page}`} type="button" aria-pressed={p.page === open.page && s.url === open.source.url} title={named ? s.title : undefined} aria-label={named ? `${s.title}, ${t("page", { page: num(p.page) })}` : undefined} onClick={() => onOpen(p)}>
                  {t("page", { page: num(p.page) })}
                </button>
              );
            })}
          </div>
        )}
        {!now && <p className="asst-reader__note" role="status">{t("sourceLoading")}</p>}
        {page && (
          <>
            <div key={key} className="asst-page" lang={hasKhmer(page.text) ? "km" : "en"}>
              {page.mark
                ? <p>{page.text.slice(0, page.mark.start)}<mark ref={markRef}>{page.text.slice(page.mark.start, page.mark.end)}</mark>{page.text.slice(page.mark.end)}</p>
                : <p>{page.text}</p>}
              <footer>{num(page.page)}</footer>
            </div>
            <p className="asst-reader__note">
              {page.mark ? t("sourceMarked") : open.claim ? t("sourceUnmarked") : null} {page.truncated && t("sourceCut")}
            </p>
          </>
        )}
        {error && (
          <div className="asst-reader__note" role="status">
            <p>{error === "missing" ? t("sourceMissing") : error === "restricted" ? t("sourceRestricted") : t("sourceFailed")}</p>
            {error === "failed" && <button type="button" className="asst-line" onClick={() => { setLoaded(null); setAttempt((n) => n + 1); }}>{t("retry")}</button>}
          </div>
        )}
      </div>
      <Actions key={open.source.url} source={open.source} page={page} pageNo={open.page} restricted={error === "restricted"} onLeave={onLeave} />
    </section>
  );
}

function Actions({ source, page, pageNo, restricted, onLeave }: { source: Source; page: SourcePage | null; pageNo: number; restricted: boolean; onLeave: () => void }) {
  const { t, num } = useAskText();
  const [copied, setCopied] = useState(false);
  const [saved, setSaved] = useState<"no" | "saving" | "yes" | "failed">("no");
  const reference = page?.reference ?? source.reference;
  const href = page?.url ?? source.url;

  const save = async () => {
    setSaved("saving");
    const res = await saveSourceToResearch(source.recordType as "book" | "research" | "publication", source.recordId!, { page: pageNo }).catch(() => ({ error: "network" }));
    setSaved("error" in res && res.error && res.error !== "already_in_list" ? "failed" : "yes");
  };

  return (
    <div className="asst-reader__acts">
      {!restricted && <Link href={href} onClick={onLeave} className="asst-solid"><BookOpen aria-hidden="true" />{t("openPage", { page: num(pageNo) })}</Link>}
      {reference && (
        <button type="button" className="asst-line" onClick={() => navigator.clipboard.writeText(reference).then(() => { setCopied(true); setTimeout(() => setCopied(false), 2_000); }, () => {})}>
          {copied ? t("citationCopied") : t("copyCitation")}
        </button>
      )}
      {source.recordId && source.recordType && (
        <button type="button" className="asst-line" disabled={saved === "saving" || saved === "yes"} onClick={save}>
          {saved === "yes" ? <Check aria-hidden="true" /> : <Bookmark aria-hidden="true" />}
          {saved === "yes" ? t("sourceSaved") : saved === "failed" ? t("saveFailed") : t("saveSource")}
        </button>
      )}
    </div>
  );
}
