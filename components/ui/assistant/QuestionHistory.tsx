"use client";

// "Your questions": what this reader asked, on this device.

import { useState } from "react";
import { PanelLeft, Plus, Search, Trash2 } from "lucide-react";
import { useAssistant } from "@/lib/ask/assistant-store";
import { matches, splitByDay, type Conversation } from "@/lib/ask/conversations";
import { useAskText } from "./use-ask-text";

export default function QuestionHistory({ onNew, onOpen, onDelete, onHide }: {
  onNew: () => void;
  onOpen: (id: string) => void;
  onDelete: (id: string) => void;
  onHide: () => void;
}) {
  const { t, locale } = useAskText();
  const s = useAssistant();
  const [query, setQuery] = useState("");
  const [now] = useState(() => Date.now());
  const found = s.items.filter((c) => matches(c, query));
  const { today, earlier } = splitByDay(found, now);
  const tag = locale === "km" ? "km-KH-u-nu-khmr" : "en-GB";
  const when = (c: Conversation, isToday: boolean) =>
    new Date(c.updatedAt).toLocaleString(tag, isToday ? { hour: "2-digit", minute: "2-digit", hourCycle: "h23" } : { day: "numeric", month: "short" });

  const group = (label: string, items: Conversation[], isToday: boolean) => items.length > 0 && (
    <section aria-label={label}>
      <h3>{label}</h3>
      <ul>
        {items.map((c) => (
          <li key={c.id}>
            <button type="button" className="asst-hist__item" aria-current={c.id === s.currentId || undefined} onClick={() => onOpen(c.id)}>
              <b>{c.title}</b>
              <small>{when(c, isToday)} · {c.record && c.scope === "record" ? c.record.title ?? t("scopeRecord", { kind: c.record.slugType }) : t("scopeLibrary")}</small>
            </button>
            <button type="button" className="asst-hist__del" aria-label={t("delete", { title: c.title })} title={t("delete", { title: c.title })} onClick={() => onDelete(c.id)}><Trash2 aria-hidden="true" /></button>
          </li>
        ))}
      </ul>
    </section>
  );

  return (
    <aside className={`asst-hist${locale === "km" ? " asst-hist--km" : ""}`} aria-label={t("yourQuestions")}>
      <div className="asst-bar">
        <h2><span>{t("yourQuestions")}</span></h2>
        <button type="button" className="asst-sq" data-hist-hide aria-label={t("hideQuestions")} title={t("hideQuestions")} onClick={onHide}><PanelLeft aria-hidden="true" /></button>
      </div>
      <div className="asst-hist__top">
        <button type="button" className="asst-solid" onClick={onNew}><Plus aria-hidden="true" />{t("newQuestion")}</button>
        <label><Search aria-hidden="true" /><input type="search" value={query} onChange={(e) => setQuery(e.target.value)} placeholder={t("searchQuestions")} aria-label={t("searchQuestions")} autoComplete="off" /></label>
      </div>
      <div className="asst-hist__list">
        {group(t("today"), today, true)}
        {group(t("earlier"), earlier, false)}
        {!found.length && <p className="asst-hist__note">{s.items.length ? t("noMatches") : t("noQuestions")}</p>}
        {s.items.length > 0 && <p className="asst-hist__note">{s.unsaved ? t("notKept") : t("keptHere")}</p>}
      </div>
    </aside>
  );
}
