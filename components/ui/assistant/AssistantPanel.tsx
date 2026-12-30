"use client";

// The assistant beside the page: docked on the right of a desktop window,
// where the page stays usable, and a modal bottom sheet below `lg`.

import { useEffect, useEffectEvent, useId, useRef, useState } from "react";
import { createPortal } from "react-dom";
import { Maximize2, Plus, X } from "lucide-react";
import { Link } from "@/i18n/navigation";
import { useFocusTrap } from "@/lib/hooks/useFocusTrap";
import { useMediaQuery } from "@/lib/hooks/useMediaQuery";
import { useMountTransition } from "@/lib/hooks/useMountTransition";
import { useSheetDrag } from "@/lib/hooks/useSheetDrag";
import { setOpen, startNew, useAssistant } from "@/lib/ask/assistant-store";
import type { AskResourceContext } from "@/lib/ask/resource-context";
import { PHONE_SHELL_QUERY } from "@/lib/nav/shell-routes";
import AssistantView from "./AssistantView";
import type { OpenSource } from "./SourceReader";
import { useAskText } from "./use-ask-text";

export default function AssistantPanel({ context }: { context: AskResourceContext | null }) {
  const { t } = useAskText();
  const s = useAssistant();
  const headingId = useId();
  const phone = useMediaQuery(PHONE_SHELL_QUERY);
  const panel = useMountTransition(s.open, 260);
  const [source, setSource] = useState<OpenSource | null>(null);
  const scrimRef = useRef<HTMLDivElement>(null);
  const active = s.open && panel.mounted;
  // The trap holds a phone reader inside the sheet. Beside a desktop page the
  // reader moves between the two, so there it only carries focus in and back.
  const sheetRef = useFocusTrap<HTMLDivElement>(active && phone, { initialFocus: "[data-ask-input]" });
  const close = () => {
    setSource(null);
    setOpen(false);
  };
  useSheetDrag({ sheetRef, scrimRef, enabled: active && phone, onClose: close });

  useEffect(() => {
    if (!active || phone) return;
    const opener = document.activeElement as HTMLElement | null;
    const sheet = sheetRef.current;
    sheet?.querySelector<HTMLElement>("[data-ask-input]")?.focus({ preventScroll: true });
    return () => {
      // Only if focus was still in the panel: closing must not pull a reader
      // back from the paragraph they had moved on to.
      if (sheet?.contains(document.activeElement) || document.activeElement === document.body) {
        const back = opener?.isConnected && opener !== document.body ? opener : document.querySelector<HTMLElement>("[data-ask-launcher]");
        back?.focus({ preventScroll: true });
      }
    };
  }, [active, phone, sheetRef]);

  const onEscape = useEffectEvent((event: KeyboardEvent) => {
    if (event.key !== "Escape" || event.defaultPrevented) return;
    // Beside a page, Escape belongs to whatever the reader is in.
    if (!phone && !sheetRef.current?.contains(document.activeElement)) return;
    event.stopPropagation();
    if (source) setSource(null);
    else close();
  });
  useEffect(() => {
    if (!active) return;
    const listener = (e: KeyboardEvent) => onEscape(e);
    window.addEventListener("keydown", listener, true);
    return () => window.removeEventListener("keydown", listener, true);
  }, [active]);

  // Desktop: the page makes room (assistant-dock rules in globals.css).
  // Phone: the page behind the sheet does not scroll.
  useEffect(() => {
    if (!active) return;
    const root = document.documentElement;
    if (!phone) {
      root.dataset.assistant = "docked";
      return () => {
        delete root.dataset.assistant;
      };
    }
    const previous = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      document.body.style.overflow = previous;
    };
  }, [active, phone]);

  if (!panel.mounted || typeof document === "undefined") return null;

  const full = s.currentId && s.items.some((c) => c.id === s.currentId)
    ? `/assistant?c=${s.currentId}`
    : s.record ? `/assistant?type=${s.record.slugType}&slug=${encodeURIComponent(s.record.slug)}` : "/assistant";

  return createPortal(
    <>
      {phone && <div ref={scrimRef} aria-hidden="true" className="asst-scrim" data-shown={panel.shown} onClick={close} />}
      <div
        ref={sheetRef}
        role="dialog"
        aria-modal={phone || undefined}
        aria-labelledby={headingId}
        tabIndex={-1}
        inert={!s.open}
        className="asst-panel"
        data-shown={panel.shown}
      >
        <AssistantView
          headingId={headingId}
          open={source}
          onOpenSource={setSource}
          onLeave={() => { if (phone) close(); }}
          actions={
            <>
              <button type="button" className="asst-sq" aria-label={t("newQuestion")} title={t("newQuestion")}
                onClick={() => { setSource(null); startNew(context); sheetRef.current?.querySelector<HTMLElement>("[data-ask-input]")?.focus(); }}><Plus aria-hidden="true" /></button>
              <Link href={full} className="asst-sq" aria-label={t("openFull")} title={t("openFull")} onClick={close}><Maximize2 aria-hidden="true" /></Link>
              <button type="button" className="asst-sq" aria-label={t("close")} title={t("close")} onClick={close}><X aria-hidden="true" /></button>
            </>
          }
        />
      </div>
    </>,
    document.body,
  );
}
