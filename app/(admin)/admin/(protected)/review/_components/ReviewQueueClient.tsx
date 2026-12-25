"use client";

import { useEffect, useRef, useState } from "react";
import { useTranslations } from "next-intl";
import { ClipboardCheck, ShieldCheck } from "lucide-react";
import type { ReviewItem, ReviewPerson } from "@/app/actions/review";
import type { CanonicalStatus } from "@/lib/content-status";
import { belongsToPendingView, isPendingView, type QueueTab } from "@/lib/review/queues";
import { EmptyState } from "@/components/admin/kit";
import QueueList from "./QueueList";
import ReviewRecord from "./ReviewRecord";
import { itemKey, type Viewer } from "./record-info";

export type QueueView = {
  tab: QueueTab;
  /** Canonical status, or "all". Always "all" on the already-published tab. */
  status: string;
  page: number;
  totalPages: number;
  pageSize: number;
  /** The ?size= in the address, carried across links. Undefined at the default. */
  size?: string;
  /** Records in this view, on every page. */
  total: number;
};

type Props = {
  /** One page of the active queue: the server does the slicing. */
  items: ReviewItem[];
  view: QueueView;
  /** Counts over the whole tab, not the current page. */
  statusCounts: { value: CanonicalStatus | "all"; count: number }[];
  reviewers: ReviewPerson[];
  viewer: Viewer;
};

/** Where the keyboard goes once the change is on screen. */
type Move = { to: "heading" | "row" | "top" | "empty" };

const NO_CHANGES = { gone: [] as string[], edits: {} as Record<string, Partial<ReviewItem>> };
const onPhone = () => window.matchMedia?.("(max-width: 767px)").matches ?? false;

export default function ReviewQueueClient({ items, view, statusCounts, reviewers, viewer }: Props) {
  const t = useTranslations("adminReview");
  const rootRef = useRef<HTMLDivElement>(null);

  // What this reviewer just did, laid over the server's rows until the server
  // sends the list again.
  const [local, setLocal] = useState(NO_CHANGES);
  const [seenItems, setSeenItems] = useState(items);
  if (seenItems !== items) {
    setSeenItems(items);
    setLocal(NO_CHANGES);
  }

  const [query, setQuery] = useState("");
  const [picked, setPicked] = useState("");
  // On a phone the list and the record are two screens.
  const [screen, setScreen] = useState<"list" | "record">("list");
  const [announcement, setAnnouncement] = useState("");
  const [move, setMove] = useState<Move | null>(null);
  // A second click on a button that has just done its work must not press the
  // next record's button, or the next step's, in the same place.
  const holding = useRef(false);

  const rows = items
    .filter((item) => !local.gone.includes(itemKey(item)))
    .map((item) => ({ ...item, ...local.edits[itemKey(item)] }));
  const term = query.trim().toLowerCase();
  const shown = term ? rows.filter((r) => `${r.title} ${r.author}`.toLowerCase().includes(term)) : rows;
  const open = shown.find((r) => itemKey(r) === picked) ?? shown[0];

  useEffect(() => {
    const root = rootRef.current;
    if (!move || !root) return;
    if (move.to === "row") {
      root.querySelector<HTMLElement>('.rev-row button[aria-current="true"]')?.focus();
      return;
    }
    if (move.to === "empty") {
      root.querySelector<HTMLElement>("[data-empty]")?.focus();
      return;
    }
    const record = root.querySelector<HTMLElement>(".adm-open");
    const scroller = root.closest(".adm-main");
    if (record && scroller) {
      // Moved by hand: scrollIntoView would also push the fixed admin frame.
      const above = record.getBoundingClientRect().top - scroller.getBoundingClientRect().top;
      const tabs = document.querySelector<HTMLElement>(".rev > .adm-tabs")?.offsetHeight ?? 0;
      if (above < tabs) scroller.scrollTop += above - tabs;
    }
    if (move.to === "heading") record?.querySelector<HTMLElement>("h2")?.focus({ preventScroll: true });
  }, [move]);

  function pick(item: ReviewItem) {
    setPicked(itemKey(item));
    setScreen("record");
    setMove({ to: onPhone() ? "heading" : "top" });
  }

  /**
   * After an action: keep the record open with its new state, or, when it no
   * longer belongs to this view, open the one that took its place. Focus lands
   * on the new record's title, never on a button: opening it decides nothing.
   */
  function handleChanged(item: ReviewItem, change: Partial<ReviewItem> | "left") {
    holding.current = true;
    window.setTimeout(() => (holding.current = false), 700);
    const key = itemKey(item);
    const next = change === "left" ? null : { ...item, ...change };
    const stays =
      next !== null &&
      next.status !== "archived" &&
      (!isPendingView(view.tab) ||
        (next.status !== "published" && belongsToPendingView(view.tab, next, viewer.id))) &&
      (view.status === "all" || next.status === view.status);

    if (stays) {
      setLocal((l) => ({ ...l, edits: { ...l.edits, [key]: { ...l.edits[key], ...(change as Partial<ReviewItem>) } } }));
      setPicked(key);
      // A new status swaps the buttons, so the one just pressed is gone.
      if (next.status !== item.status) setMove({ to: "heading" });
      return;
    }

    const index = shown.findIndex((r) => itemKey(r) === key);
    const rest = shown.filter((r) => itemKey(r) !== key);
    const following = rest[Math.min(index, rest.length - 1)];
    const left = Math.max(0, view.total - local.gone.length - 1);

    setLocal((l) => ({ ...l, gone: [...l.gone, key] }));
    setPicked(following ? itemKey(following) : "");
    setScreen("list");
    setAnnouncement(left === 0 ? t("announce.queueClear") : t("announce.remaining", { count: left }));
    setMove({ to: !following ? "empty" : onPhone() ? "row" : "heading" });
  }

  return (
    <div ref={rootRef}>
      {rows.length === 0 ? (
        <div data-empty="" tabIndex={-1} className="rev-empty">
          <EmptyState
            icon={isPendingView(view.tab) ? <ClipboardCheck /> : <ShieldCheck />}
            title={t(`empty.${view.tab}.title`)}
            description={t(`empty.${view.tab}.description`)}
          />
        </div>
      ) : (
        <div className="adm-split rev-split" data-view={open ? screen : "list"}>
          <QueueList
            rows={shown}
            openKey={open && itemKey(open)}
            query={query}
            onQuery={setQuery}
            onPick={pick}
            view={view}
            statusCounts={statusCounts}
            viewerId={viewer.id}
          />
          <section className="adm-open" aria-label={t("record.label")}>
            {open ? (
              <ReviewRecord
                key={itemKey(open)}
                item={open}
                tab={view.tab}
                reviewers={reviewers}
                viewer={viewer}
                onChanged={handleChanged}
                onBack={() => {
                  setScreen("list");
                  setMove({ to: "row" });
                }}
                mayAct={() => !holding.current}
              />
            ) : (
              <p className="adm-meta">{t("record.choose")}</p>
            )}
          </section>
        </div>
      )}
      <p aria-live="polite" className="sr-only">
        {announcement}
      </p>
    </div>
  );
}
